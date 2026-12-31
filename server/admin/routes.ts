import { Router, type RequestHandler } from "express";
import { Role } from "@prisma/client";
import { fromNodeHeaders } from "better-auth/node";
import type {
  AdminClientAppointmentDto,
  AdminClientDetailResponse,
  AdminClientListResponse,
  AdminUserListResponse,
  AdminUserResponse,
  AuthUser,
} from "../../shared/contracts.js";
import {
  findAllAppointmentsForClientStats,
  findRecentAppointmentsForClient,
  type ClientAppointmentAggregateRow,
} from "../appointments/queries.js";
import { auth } from "../auth/auth.js";
import { requireRole } from "../auth/session.js";
import { ApiError } from "../shared/errors.js";
import { validateBody, validateParams, validateQuery } from "../shared/validation.js";
import {
  findAdminClient,
  findUserAccount,
  listAdminClients,
  listAllUsers,
  setBarberCommission,
  setUserStatus,
} from "../users/queries.js";
import { buildClientLoyaltySummary } from "./loyalty.js";
import {
  adminClientsQuerySchema,
  adminUserIdParamsSchema,
  adminUsersQuerySchema,
  updateUserCommissionSchema,
  updateUserStatusSchema,
  type AdminClientsQuery,
  type AdminUserIdParams,
  type AdminUsersQuery,
  type UpdateUserCommissionInput,
  type UpdateUserStatusInput,
} from "./schemas.js";

/**
 * Backend de staff y clientes del panel admin (INC-14 / INC-25 / Fase A). `User.status`
 * es la fuente de verdad: al desactivar se revocan las sesiones del usuario.
 */
export function createAdminUsersRouter(writeGuard: RequestHandler): Router {
  const router = Router();

  router.use(requireRole("ADMIN"));

  router.get("/users", validateQuery(adminUsersQuerySchema), async (_req, res) => {
    const { scope } = res.locals.query as AdminUsersQuery;
    const roles =
      scope === "staff"
        ? [Role.ADMIN, Role.BARBER]
        : scope === "clients"
          ? [Role.CLIENT]
          : undefined;
    const body: AdminUserListResponse = { users: await listAllUsers({ roles }) };
    res.status(200).json(body);
  });

  router.get("/clients", validateQuery(adminClientsQuerySchema), async (_req, res) => {
    const query = res.locals.query as AdminClientsQuery;
    const clients = await listAdminClients({ status: query.status, query: query.q });
    const rows =
      clients.length > 0
        ? await findAllAppointmentsForClientStats(clients.map((client) => client.id))
        : [];
    const byClient = new Map<string, ClientAppointmentAggregateRow[]>();
    for (const row of rows) {
      const list = byClient.get(row.clientId) ?? [];
      list.push(row);
      byClient.set(row.clientId, list);
    }

    const nowMs = Date.now();
    const summaries = clients
      .map((client) => buildClientLoyaltySummary(client, byClient.get(client.id) ?? [], nowMs))
      .sort((a, b) => b.totalSpentCents - a.totalSpentCents || a.name.localeCompare(b.name));

    const body: AdminClientListResponse = { clients: summaries };
    res.status(200).json(body);
  });

  router.get("/clients/:id", validateParams(adminUserIdParamsSchema), async (_req, res) => {
    const { id } = res.locals.params as AdminUserIdParams;
    const client = await findAdminClient(id);
    if (!client) {
      throw new ApiError(404, "NOT_FOUND", "Cliente no encontrado");
    }

    const [allRows, recentRows] = await Promise.all([
      findAllAppointmentsForClientStats([client.id]),
      findRecentAppointmentsForClient(client.id, 20),
    ]);

    const summary = buildClientLoyaltySummary(client, allRows, Date.now());
    const appointments: AdminClientAppointmentDto[] = recentRows.map((item) => ({
      id: item.id,
      startsAt: item.startsAt.toISOString(),
      durationMin: item.durationMin,
      priceCents: item.priceCents,
      status: item.status,
      barberName: item.barber.name,
      serviceName:
        item.items && item.items.length > 1
          ? item.items.map((sub) => sub.service.name).join(" + ")
          : item.service.name,
    }));

    const body: AdminClientDetailResponse = {
      client: { ...summary, appointments },
    };
    res.status(200).json(body);
  });

  router.patch(
    "/users/:id/status",
    writeGuard,
    validateParams(adminUserIdParamsSchema),
    validateBody(updateUserStatusSchema),
    async (req, res) => {
      const { id } = res.locals.params as AdminUserIdParams;
      const actor = res.locals.user as AuthUser;
      const { status } = req.body as UpdateUserStatusInput;

      const target = await findUserAccount(id);
      if (!target) {
        throw new ApiError(404, "NOT_FOUND", "Usuario no encontrado");
      }
      if (target.id === actor.id && status === "INACTIVE") {
        throw new ApiError(403, "FORBIDDEN", "No puedes desactivar tu propia cuenta");
      }

      const user = await setUserStatus(id, status);

      if (status === "INACTIVE") {
        try {
          await auth.api.revokeUserSessions({
            body: { userId: id },
            headers: fromNodeHeaders(req.headers),
          });
        } catch {
          // La sesión ya no autentica: login/getCurrentUser exigen ACTIVE (AGENTS §4).
        }
      }

      const body: AdminUserResponse = { user };
      res.status(200).json(body);
    },
  );

  router.patch(
    "/users/:id/commission",
    writeGuard,
    validateParams(adminUserIdParamsSchema),
    validateBody(updateUserCommissionSchema),
    async (req, res) => {
      const { id } = res.locals.params as AdminUserIdParams;
      const { commissionPercent } = req.body as UpdateUserCommissionInput;

      const target = await findUserAccount(id);
      if (!target) {
        throw new ApiError(404, "NOT_FOUND", "Usuario no encontrado");
      }
      if (target.role !== "BARBER") {
        throw new ApiError(400, "INVALID_ROLE", "La comisión solo aplica a cuentas BARBER");
      }

      const user = await setBarberCommission(id, commissionPercent);
      const body: AdminUserResponse = { user };
      res.status(200).json(body);
    },
  );

  return router;
}
