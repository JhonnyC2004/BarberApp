import { Router, type Request, type RequestHandler, type Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { UserStatus } from "@prisma/client";
import type { AuthResponse } from "../../shared/contracts.js";
import { prisma } from "../db/prisma.js";
import { ApiError } from "../shared/errors.js";
import type { InMemoryRateLimiter } from "../shared/rate-limit.js";
import { validateBody } from "../shared/validation.js";
import { auth } from "./auth.js";
import {
  loginSchema,
  phoneSchema,
  registerSchema,
  resetPasswordSchema,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from "./schemas.js";
import { getCurrentUser, requireRole, toAuthUser } from "./session.js";

function syntheticEmail(username: string): string {
  return `${username.toLowerCase()}@barberia.local`;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function forwardSetCookies(res: Response, headers: Headers): void {
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) {
    res.setHeader("Set-Cookie", cookies);
  }
}

function rateLimitKey(req: Request, identifier: string): string {
  const ip = req.ip ?? req.socket.remoteAddress ?? "desconocido";
  return `${ip}:${identifier.trim().toLowerCase()}`;
}

export interface AuthRouterOptions {
  loginLimiter: InMemoryRateLimiter;
  /** S1: límite de escrituras; en registro (anónimo) la clave es la IP. */
  writeGuard: RequestHandler;
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const router = Router();

  router.post("/register", options.writeGuard, validateBody(registerSchema), async (req, res) => {
    const { username, fullName, phone, password } = req.body as RegisterInput;
    const normalized = username.toLowerCase();

    try {
      const result = await auth.api.signUpEmail({
        body: {
          email: syntheticEmail(normalized),
          password,
          name: fullName,
          username: normalized,
          phone,
        },
        returnHeaders: true,
      });

      const user = toAuthUser(result.response.user);
      if (!user) {
        throw new ApiError(500, "INTERNAL_ERROR", "Error interno");
      }

      forwardSetCookies(res, result.headers);
      const body: AuthResponse = { user };
      res.status(201).json(body);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiError(409, "USER_EXISTS", "Usuario o telefono ya registrado");
      }

      const message = error instanceof Error ? error.message : "";
      if (/exist|duplicate|unique/i.test(message)) {
        throw new ApiError(409, "USER_EXISTS", "Usuario o telefono ya registrado");
      }

      throw error;
    }
  });

  router.post("/login", validateBody(loginSchema), async (req, res) => {
    const { identifier, password } = req.body as LoginInput;
    const limiterKey = rateLimitKey(req, identifier);
    const decision = options.loginLimiter.consume(limiterKey);

    if (!decision.allowed) {
      res.setHeader("Retry-After", String(decision.retryAfterSeconds));
      throw new ApiError(429, "RATE_LIMITED", "Demasiados intentos. Intenta de nuevo mas tarde.");
    }

    let username = identifier;

    if (phoneSchema.safeParse(identifier).success) {
      const user = await prisma.user.findUnique({
        where: { phone: identifier },
        select: { username: true, status: true },
      });

      if (!user?.username || user.status === UserStatus.INACTIVE) {
        throw new ApiError(401, "INVALID_CREDENTIALS", "Credenciales invalidas");
      }

      username = user.username;
    } else {
      const user = await prisma.user.findFirst({
        where: { username: { equals: identifier, mode: "insensitive" } },
        select: { status: true },
      });

      if (user?.status === UserStatus.INACTIVE) {
        throw new ApiError(401, "INVALID_CREDENTIALS", "Credenciales invalidas");
      }
    }

    const signedIn = await auth.api
      .signInUsername({
        body: { username, password },
        returnHeaders: true,
      })
      .catch(() => {
        throw new ApiError(401, "INVALID_CREDENTIALS", "Credenciales invalidas");
      });

    const user = toAuthUser(signedIn.response.user);
    if (!user) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Credenciales invalidas");
    }

    options.loginLimiter.reset(limiterKey);
    forwardSetCookies(res, signedIn.headers);
    const body: AuthResponse = { user };
    res.status(200).json(body);
  });

  router.get("/me", async (req, res) => {
    const user = await getCurrentUser(req);
    if (!user) {
      throw new ApiError(401, "UNAUTHENTICATED", "No autenticado");
    }

    const body: AuthResponse = { user };
    res.status(200).json(body);
  });

  return router;
}

export function createAdminRouter(writeGuard: RequestHandler): Router {
  const router = Router();

  router.post(
    "/users/:id/reset-password",
    requireRole("ADMIN"),
    writeGuard,
    validateBody(resetPasswordSchema),
    async (req, res) => {
      const rawTargetId = req.params.id;
      const targetId = Array.isArray(rawTargetId) ? rawTargetId[0] : rawTargetId;
      if (!targetId) {
        throw new ApiError(400, "VALIDATION_ERROR", "Datos invalidos");
      }

      const target = await prisma.user.findUnique({
        where: { id: targetId },
      });
      if (!target) {
        throw new ApiError(404, "NOT_FOUND", "Usuario no encontrado");
      }

      const { newPassword } = req.body as ResetPasswordInput;

      try {
        const headers = fromNodeHeaders(req.headers);
        await auth.api.setUserPassword({
          body: { userId: target.id, newPassword },
          headers,
        });
        await auth.api.revokeUserSessions({
          body: { userId: target.id },
          headers,
        });
      } catch {
        throw new ApiError(400, "RESET_FAILED", "No se pudo actualizar la contrasena");
      }

      res.status(204).end();
    },
  );

  return router;
}
