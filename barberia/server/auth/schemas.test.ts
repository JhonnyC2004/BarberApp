import { describe, expect, it } from "vitest";
import { formatZodIssues } from "../shared/validation.js";
import { loginSchema, registerSchema, resetPasswordSchema } from "./schemas.js";

describe("schemas de autenticacion", () => {
  it("acepta un registro valido y descarta campos desconocidos", () => {
    const result = registerSchema.safeParse({
      username: "cliente_1",
      fullName: "Cliente Uno",
      phone: "+593900000021",
      password: "password123",
      role: "ADMIN",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty("role");
    }
  });

  it("devuelve el detalle de cada campo invalido", () => {
    const result = registerSchema.safeParse({
      username: "x",
      fullName: "",
      phone: "abc",
      password: "123",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = formatZodIssues(result.error).map((detail) => detail.field);
      expect(fields).toEqual(expect.arrayContaining(["username", "fullName", "phone", "password"]));
    }
  });

  it("valida login y reset de contrasena", () => {
    expect(
      loginSchema.safeParse({
        identifier: "cliente_1",
        password: "password123",
      }).success,
    ).toBe(true);
    expect(loginSchema.safeParse({ identifier: "", password: "" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ newPassword: "corta" }).success).toBe(false);
  });
});
