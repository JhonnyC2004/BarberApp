import { Router, type RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import type { AdminUserListResponse, AdminUserResponse, AuthUser } from "../../shared/contracts.js";
import { auth } from "../auth/auth.js";
import { requireRole } from "../auth/session.js";
import { ApiError } from "../shared/errors.js";
import { validateBody, validateParams } from "../shared/validation.js";
import { findUserAccount, listAllUsers, setUserStatus } from "../users/queries.js";
import {
  adminUserIdParamsSchema,
  updateUserStatusSchema,
  type AdminUserIdParams,
  type UpdateUserStatusInput,
} from "./schemas.js";

/**
 * Backend mínimo de staff del panel admin (INC-14/D1). `User.status` es la
 * fuente de verdad: no se usa el plugin `ban` de Better Auth y al desactivar
 * se revocan las sesiones del usuario.
 */
export function createAdminUsersRouter(writeGuard: RequestHandler): Router {
  const router = Router();

  router.use(requireRole("ADMIN"));

  router.get("/users", async (_req, res) => {
    const body: AdminUserListResponse = { users: await listAllUsers() };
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
