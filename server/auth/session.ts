import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { UserStatus } from "@prisma/client";
import { z } from "zod";
import { APP_ROLES, type AppRole, type AuthUser } from "../../shared/contracts.js";
import { prisma } from "../db/prisma.js";
import { ApiError } from "../shared/errors.js";
import { auth } from "./auth.js";

const roleSchema = z.enum(APP_ROLES);

export function toAuthUser(user: {
  id: string;
  username?: string | null;
  name: string;
  role?: string | null;
}): AuthUser | null {
  const role = roleSchema.safeParse(user.role);
  if (!role.success) {
    return null;
  }

  return {
    id: user.id,
    username: user.username ?? null,
    name: user.name,
    role: role.data,
  };
}

export async function getCurrentUser(req: Request): Promise<AuthUser | null> {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });

  if (!session) {
    return null;
  }

  const account = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { status: true },
  });

  if (account?.status !== UserStatus.ACTIVE) {
    return null;
  }

  return toAuthUser(session.user);
}

/**
 * F-1: el handler de Better Auth gestiona sesiones por su cuenta y no pasa por
 * `getCurrentUser`. Con `User.status = INACTIVE` escrito en BD sin revocar, la
 * sesión seguiría viva en `/api/auth/*`; esta guarda la rechaza igual que
 * `/api/me` (AGENTS §4), sin usar el flag `ban` de la librería (D1).
 */
export function rejectInactiveSession() {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (session) {
        const account = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { status: true },
        });
        if (!account || account.status !== UserStatus.ACTIVE) {
          next(new ApiError(401, "UNAUTHENTICATED", "No autenticado"));
          return;
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** F-2: toda la gestión de cuentas/estados pasa por `/api/admin/users`. */
export function blockAuthAdminEndpoints() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (req.path === "/api/auth/admin" || req.path.startsWith("/api/auth/admin/")) {
      next(
        new ApiError(
          403,
          "FORBIDDEN",
          "La gestión de cuentas se realiza en /api/admin/users",
        ),
      );
      return;
    }
    next();
  };
}

export function requireRole(...allowed: AppRole[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await getCurrentUser(req);
      if (!user) {
        next(new ApiError(401, "UNAUTHENTICATED", "No autenticado"));
        return;
      }

      if (!allowed.includes(user.role)) {
        next(new ApiError(403, "FORBIDDEN", "Sin permisos"));
        return;
      }

      res.locals.user = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}
