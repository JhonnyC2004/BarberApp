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

const AUTH_SIGN_OUT_PATH = "/api/auth/sign-out";

/**
 * Endpoints nativos de Better Auth expuestos por HTTP (ADR-0003, INC-15/Q1).
 * Se valida tanto el método HTTP como la ruta exacta (`C-01`).
 * Registro, login y gestión de cuentas pasan por los endpoints propios con
 * Zod, que invocan `auth.api.*` internamente sin pasar por HTTP.
 */
export const AUTH_HTTP_ALLOWLIST: ReadonlySet<string> = new Set([
  `POST ${AUTH_SIGN_OUT_PATH}`,
  "GET /api/auth/get-session",
]);

/**
 * F-1: el handler de Better Auth gestiona sesiones por su cuenta y no pasa por
 * `getCurrentUser`. Con `User.status = INACTIVE` escrito en BD sin revocar, la
 * sesión seguiría viva en `/api/auth/*`; esta guarda la rechaza igual que
 * `/api/me` (AGENTS §4), sin usar el flag `ban` de la librería (D1).
 */
export function rejectInactiveSession() {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    // `POST sign-out` queda exento: un usuario INACTIVE debe poder cerrar su
    // sesión y limpiar la cookie (borrar la sesión nunca concede acceso).
    if (req.method.toUpperCase() === "POST" && req.path === AUTH_SIGN_OUT_PATH) {
      next();
      return;
    }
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

/**
 * F-2/F-4: lista blanca de `/api/auth/*`. Todo lo demás (`admin/*`,
 * `sign-up/email`, `sign-in/*`, `update-user`, `change-password`, ...) se
 * saltaría el borde de la app (Zod, limitador de login, rechazo de INACTIVE).
 */
export function restrictAuthEndpoints() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const key = `${req.method.toUpperCase()} ${req.path}`;
    if (AUTH_HTTP_ALLOWLIST.has(key)) {
      next();
      return;
    }
    next(
      new ApiError(
        403,
        "FORBIDDEN",
        "Endpoint de autenticación no disponible; usa la API de la aplicación",
      ),
    );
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
