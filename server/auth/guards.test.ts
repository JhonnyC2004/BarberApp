import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../shared/errors.js";
import { blockAuthAdminEndpoints } from "./session.js";

function fakeRequest(path: string): Request {
  return { path } as unknown as Request;
}

describe("bloqueo de /api/auth/admin/* (F-2)", () => {
  const guard = blockAuthAdminEndpoints();
  const res = {} as Response;

  it("rechaza los endpoints administrativos del plugin con 403 uniforme", () => {
    for (const path of [
      "/api/auth/admin",
      "/api/auth/admin/list-users",
      "/api/auth/admin/impersonate-user",
      "/api/auth/admin/ban-user",
      "/api/auth/admin/set-role",
      "/api/auth/admin/remove-user",
    ]) {
      const next = vi.fn();
      guard(fakeRequest(path), res, next as unknown as NextFunction);
      const error = next.mock.calls[0]?.[0] as ApiError;
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(403);
      expect(error.code).toBe("FORBIDDEN");
    }
  });

  it("deja pasar el resto de endpoints de auth", () => {
    for (const path of [
      "/api/auth/get-session",
      "/api/auth/sign-in/username",
      "/api/auth/sign-out",
    ]) {
      const next = vi.fn();
      guard(fakeRequest(path), res, next as unknown as NextFunction);
      expect(next).toHaveBeenCalledWith();
    }
  });
});
