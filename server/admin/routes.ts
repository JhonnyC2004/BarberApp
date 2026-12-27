import { Router, type RequestHandler } from "express";
import { Role } from "@prisma/client";
import { fromNodeHeaders } from "better-auth/node";
import type {
  AdminClientAppointmentDto,
  AdminClientDetailResponse,
  AdminClientListResponse,
  AdminClientSummaryDto,
  AdminUserListResponse,
  AdminUserResponse,
  AuthUser,
  ClientSegmentTag,
} from "../../shared/contracts.js";
import {
  findAllAppointmentsForClientStats,
  findRecentAppointmentsForClient,
  type ClientAppointmentAggregateRow,
} from "../appointments/queries.js";
import { auth } from "../auth/auth.js";
import { requireRole } from "../auth/session.js";
import { isAtRiskClient } from "../metrics/metrics.js";
import { ApiError } from "../shared/errors.js";
import { validateBody, validateParams, validateQuery } from "../shared/validation.js";
import {
  findAdminClient,
  findUserAccount,
  listAdminClients,
  listAllUsers,
  setUserStatus,
  type AdminClientRecord,
} from "../users/queries.js";
import {
  adminClientsQuerySchema,
  adminUserIdParamsSchema,
  adminUsersQuerySchema,
  updateUserStatusSchema,
  type AdminClientsQuery,
  type AdminUserIdParams,
  type AdminUsersQuery,
  type UpdateUserStatusInput,
} from "./schemas.js";

function computeClientTag(
  client: AdminClientRecord,
  stats: {
    completedCount: number;
    hasUpcoming: boolean;
    lastVisitMs: number | null;
  },
  nowMs: number,
): ClientSegmentTag {
  if (client.status === "INACTIVE") {
    return "INACTIVE";
  }
  if (
    isAtRiskClient({
      status: client.status,
      role: "CLIENT",
      hasCompleted: stats.completedCount > 0,
      lastCompletedMs: stats.lastVisitMs,
      hasUpcoming: stats.hasUpcoming,
      nowMs,
    })
  ) {
    return "AT_RISK";
  }
  if (stats.completedCount >= 10) {
    return "VIP";
  }
  if (stats.completedCount >= 4) {
    return "FREQUENT";
  }
  if (stats.completedCount <= 1) {
    return "NEW";
  }
  return "REGULAR";
}

function buildClientSummary(
  client: AdminClientRecord,
  rows: readonly ClientAppointmentAggregateRow[],
  nowMs: number,
): AdminClientSummaryDto {
  let completedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  let totalSpentCents = 0;
  let lastVisitMs: number | null = null;
  let hasUpcomingAppointment = false;

  for (const row of rows) {
    const startMs = row.startsAt.getTime();
    if (row.status === "COMPLETED") {
      completedCount += 1;
      totalSpentCents += row.priceCents;
      if (lastVisitMs === null || startMs > lastVisitMs) {
        lastVisitMs = startMs;
      }
    } else if (row.status === "CANCELLED") {
      cancelledCount += 1;
    } else if (row.status === "NO_SHOW") {
      noShowCount += 1;
    } else if (row.status === "CONFIRMED" && startMs >= nowMs) {
      hasUpcomingAppointment = true;
    }
  }

  return {
    id: client.id,
    username: client.username,
    name: client.name,
    phone: client.phone,
    status: client.status,
    completedCount,
    cancelledCount,
    noShowCount,
    totalSpentCents,
    lastVisitAt: lastVisitMs !== null ? new Date(lastVisitMs).toISOString() : null,
    hasUpcomingAppointment,
    tag: computeClientTag(
      client,
      { completedCount, hasUpcoming: hasUpcomingAppointment, lastVisitMs },
      nowMs,
    ),
  };
}

/**
 * Backend de staff y clientes del panel admin (INC-14 / INC-25). `User.status`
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
      .map((client) => buildClientSummary(client, byClient.get(client.id) ?? [], nowMs))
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

    const summary = buildClientSummary(client, allRows, Date.now());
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

  return router;
}
