import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/errors.js";
import { AUTH_HTTP_ALLOWLIST, rejectInactiveSession, restrictAuthEndpoints } from "./session.js";

function fakeRequest(path: string, method = "POST"): Request {
  return { method, path } as unknown as Request;
}

describe("lista blanca de /api/auth/* (F-2/F-4/C-01)", () => {
  const guard = restrictAuthEndpoints();
  const res = {} as Response;

  it("rechaza con 403 uniforme todo lo que no está en la lista blanca", () => {
    for (const [method, path] of [
      ["GET", "/api/auth/admin"],
      ["GET", "/api/auth/admin/list-users"],
      ["POST", "/api/auth/admin/impersonate-user"],
      ["POST", "/api/auth/admin/ban-user"],
      ["POST", "/api/auth/admin/set-role"],
      ["POST", "/api/auth/admin/remove-user"],
      ["POST", "/api/auth/sign-up/email"],
      ["POST", "/api/auth/sign-in/email"],
      ["POST", "/api/auth/sign-in/username"],
      ["POST", "/api/auth/update-user"],
      ["POST", "/api/auth/change-password"],
      ["GET", "/api/auth/list-sessions"],
      ["POST", "/api/auth/revoke-sessions"],
      ["POST", "/api/auth/is-username-available"],
      ["POST", "/api/auth/sign-out/"],
      ["GET", "/api/auth/get-session/"],
      ["GET", "/api/auth/get-session/extra"],
      ["GET", "/api/auth/"],
      ["POST", "/api/AUTH/sign-up/email"],
      ["POST", "/api/auth/SIGN-IN/username"],
      ["POST", "/api/auth/SIGN-OUT"],
      ["GET", "/api/auth/GET-SESSION"],
      ["POST", "/api/auth//sign-up/email"],
      ["POST", "/api/auth/sign-out/../sign-up/email"],
      // Regresión [C-01]: métodos no permitidos sobre rutas de la lista blanca.
      ["GET", "/api/auth/sign-out"],
      ["DELETE", "/api/auth/sign-out"],
      ["PUT", "/api/auth/sign-out"],
      ["POST", "/api/auth/get-session"],
      ["DELETE", "/api/auth/get-session"],
    ] as const) {
      const next = vi.fn();
      guard(fakeRequest(path, method), res, next as unknown as NextFunction);
      const error = next.mock.calls[0]?.[0] as ApiError;
      expect(error, `${method} ${path}`).toBeInstanceOf(ApiError);
      expect(error.status).toBe(403);
      expect(error.code).toBe("FORBIDDEN");
    }
  });

  it("deja pasar solo POST sign-out y GET get-session", () => {
    expect([...AUTH_HTTP_ALLOWLIST].sort()).toEqual([
      "GET /api/auth/get-session",
      "POST /api/auth/sign-out",
    ]);
    for (const [method, path] of [
      ["POST", "/api/auth/sign-out"],
      ["post", "/api/auth/sign-out"],
      ["GET", "/api/auth/get-session"],
      ["get", "/api/auth/get-session"],
    ] as const) {
      const next = vi.fn();
      guard(fakeRequest(path, method), res, next as unknown as NextFunction);
      expect(next).toHaveBeenCalledWith();
    }
  });
});

describe("exención de POST sign-out en rejectInactiveSession (F-1/H-2/C-01)", () => {
  it("deja pasar POST /api/auth/sign-out sin consultar sesión ni BD", async () => {
    const guard = rejectInactiveSession();
    const next = vi.fn();
    await guard(
      fakeRequest("/api/auth/sign-out", "POST"),
      {} as Response,
      next as unknown as NextFunction,
    );
    expect(next).toHaveBeenCalledWith();
  });
});
