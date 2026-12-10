import { Router, type Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { z } from "zod";
import type { ApiErrorResponse, AuthResponse } from "../../shared/contracts.js";
import { prisma } from "../db/prisma.js";
import { auth } from "./auth.js";
import { getCurrentUser, requireRole, toAuthUser } from "./session.js";

const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(30)
  .regex(
    /^(?=.*[A-Za-z])[A-Za-z0-9._]+$/,
    "El usuario debe tener al menos una letra y solo letras, numeros, punto o guion bajo",
  );

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{7,15}$/);
const passwordSchema = z.string().min(8).max(128);

const registerSchema = z.object({
  username: usernameSchema,
  fullName: z.string().trim().min(1).max(120),
  phone: phoneSchema.optional(),
  password: passwordSchema,
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(128),
});

const resetPasswordSchema = z.object({
  newPassword: passwordSchema,
});

function sendError(res: Response, status: number, code: string, message: string): void {
  const body: ApiErrorResponse = { error: { code, message } };
  res.status(status).json(body);
}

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

export function createAuthRouter(): Router {
  const router = Router();

  router.post("/register", async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, "VALIDATION_ERROR", "Datos invalidos");
      return;
    }

    const { username, fullName, phone, password } = parsed.data;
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
        sendError(res, 500, "INTERNAL_ERROR", "Error interno");
        return;
      }

      forwardSetCookies(res, result.headers);
      const body: AuthResponse = { user };
      res.status(201).json(body);
    } catch (error) {
      if (isUniqueViolation(error)) {
        sendError(res, 409, "USER_EXISTS", "Usuario o telefono ya registrado");
        return;
      }

      const message = error instanceof Error ? error.message : "";
      if (/exist|duplicate|unique/i.test(message)) {
        sendError(res, 409, "USER_EXISTS", "Usuario o telefono ya registrado");
        return;
      }

      sendError(res, 500, "INTERNAL_ERROR", "Error interno");
    }
  });

  router.post("/login", async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, "VALIDATION_ERROR", "Datos invalidos");
      return;
    }

    const { identifier, password } = parsed.data;

    try {
      let username = identifier;

      if (phoneSchema.safeParse(identifier).success) {
        const user = await prisma.user.findUnique({
          where: { phone: identifier },
          select: { username: true },
        });

        if (!user?.username) {
          sendError(res, 401, "INVALID_CREDENTIALS", "Credenciales invalidas");
          return;
        }

        username = user.username;
      }

      const result = await auth.api.signInUsername({
        body: { username, password },
        returnHeaders: true,
      });

      const user = toAuthUser(result.response.user);
      if (!user) {
        sendError(res, 401, "INVALID_CREDENTIALS", "Credenciales invalidas");
        return;
      }

      forwardSetCookies(res, result.headers);
      const body: AuthResponse = { user };
      res.status(200).json(body);
    } catch {
      sendError(res, 401, "INVALID_CREDENTIALS", "Credenciales invalidas");
    }
  });

  router.get("/me", async (req, res) => {
    try {
      const user = await getCurrentUser(req);
      if (!user) {
        sendError(res, 401, "UNAUTHENTICATED", "No autenticado");
        return;
      }

      const body: AuthResponse = { user };
      res.status(200).json(body);
    } catch {
      sendError(res, 500, "INTERNAL_ERROR", "Error interno");
    }
  });

  return router;
}

export function createAdminRouter(): Router {
  const router = Router();

  router.post("/users/:id/reset-password", requireRole("ADMIN"), async (req, res) => {
    const rawTargetId = req.params.id;
    const targetId = Array.isArray(rawTargetId) ? rawTargetId[0] : rawTargetId;
    if (!targetId) {
      sendError(res, 400, "VALIDATION_ERROR", "Datos invalidos");
      return;
    }

    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, "VALIDATION_ERROR", "Datos invalidos");
      return;
    }

    const target = await prisma.user.findUnique({ where: { id: targetId } });
    if (!target) {
      sendError(res, 404, "NOT_FOUND", "Usuario no encontrado");
      return;
    }

    try {
      const headers = fromNodeHeaders(req.headers);
      await auth.api.setUserPassword({
        body: { userId: target.id, newPassword: parsed.data.newPassword },
        headers,
      });
      await auth.api.revokeUserSessions({
        body: { userId: target.id },
        headers,
      });
      res.status(204).end();
    } catch {
      sendError(res, 400, "RESET_FAILED", "No se pudo actualizar la contrasena");
    }
  });

  return router;
}
