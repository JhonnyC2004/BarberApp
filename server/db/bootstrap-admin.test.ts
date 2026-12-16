import { describe, expect, it, vi } from "vitest";
import {
  bootstrapAdminEnvSchema,
  bootstrapInitialAdmin,
  type BootstrapAdminDeps,
} from "./bootstrap-admin.js";

const VALID_ENV: NodeJS.ProcessEnv = {
  ADMIN_USERNAME: "Admin_Prod",
  ADMIN_PASSWORD: "SuperSeguro!Password2026",
  ADMIN_NAME: "Administrador Principal",
  ADMIN_PHONE: "+593987654321",
};

function makeDeps(overrides: Partial<BootstrapAdminDeps> = {}): BootstrapAdminDeps {
  return {
    hasAnyAdmin: vi.fn().mockResolvedValue(false),
    hasConflictingUser: vi.fn().mockResolvedValue(false),
    createAdmin: vi.fn().mockResolvedValue("admin-uuid-1"),
    ...overrides,
  };
}

describe("bootstrapAdminEnvSchema", () => {
  it("valida y normaliza las credenciales del admin inicial", () => {
    const parsed = bootstrapAdminEnvSchema.parse({
      username: "  Admin_Prod ",
      password: "SuperSeguro!Password2026",
      name: "  Administrador  ",
      phone: "+593987654321",
    });

    expect(parsed).toEqual({
      username: "admin_prod",
      password: "SuperSeguro!Password2026",
      name: "Administrador",
      phone: "+593987654321",
    });
  });

  it("rechaza contraseñas de desarrollo o menores de 12 caracteres", () => {
    for (const password of [
      "admin1234",
      "ADMIN1234",
      "barbero1234",
      "cliente1234",
      "corta123456",
      "a".repeat(129),
    ]) {
      expect(() =>
        bootstrapAdminEnvSchema.parse({
          username: "admin",
          password,
          name: "Admin",
          phone: "+593987654321",
        }),
      ).toThrow();
    }
  });

  it("rechaza teléfono, nombre o longitud de usuario inválidos", () => {
    expect(() =>
      bootstrapAdminEnvSchema.parse({
        username: "ab",
        password: "SuperSeguro!Password2026",
        name: "Admin",
        phone: "+593987654321",
      }),
    ).toThrow();

    expect(() =>
      bootstrapAdminEnvSchema.parse({
        username: "admin",
        password: "SuperSeguro!Password2026",
        name: "A",
        phone: "+593987654321",
      }),
    ).toThrow();

    expect(() =>
      bootstrapAdminEnvSchema.parse({
        username: "admin",
        password: "SuperSeguro!Password2026",
        name: "Admin",
        phone: "no-es-telefono",
      }),
    ).toThrow();
  });

  it("[C-03] rechaza usernames incompatibles con Better Auth (guion) o ambiguos con teléfono (solo dígitos)", () => {
    for (const username of ["admin-prod", "1234567", "0999123456"]) {
      expect(() =>
        bootstrapAdminEnvSchema.parse({
          username,
          password: "SuperSeguro!Password2026",
          name: "Administrador",
          phone: "+593987654321",
        }),
      ).toThrow();
    }
  });
});

describe("bootstrapInitialAdmin (INC-16 / P3)", () => {
  it("no modifica ni reactiva cuentas si ya existe algún ADMIN (sin requerir env)", async () => {
    const deps = makeDeps({ hasAnyAdmin: vi.fn().mockResolvedValue(true) });

    const result = await bootstrapInitialAdmin({}, deps);

    expect(result).toEqual({ created: false, reason: "already_exists" });
    expect(deps.hasConflictingUser).not.toHaveBeenCalled();
    expect(deps.createAdmin).not.toHaveBeenCalled();
  });

  it("crea el admin inicial cuando no existe ningún ADMIN", async () => {
    const deps = makeDeps();

    const result = await bootstrapInitialAdmin(VALID_ENV, deps);

    expect(result).toEqual({ created: true, userId: "admin-uuid-1" });
    expect(deps.hasConflictingUser).toHaveBeenCalledWith("admin_prod", "+593987654321");
    expect(deps.createAdmin).toHaveBeenCalledWith({
      username: "admin_prod",
      password: "SuperSeguro!Password2026",
      name: "Administrador Principal",
      phone: "+593987654321",
    });
  });

  it("falla si ADMIN_USERNAME o ADMIN_PHONE ya pertenece a otro usuario existente", async () => {
    const deps = makeDeps({ hasConflictingUser: vi.fn().mockResolvedValue(true) });

    await expect(bootstrapInitialAdmin(VALID_ENV, deps)).rejects.toThrow(/ya pertenece/i);
    expect(deps.createAdmin).not.toHaveBeenCalled();
  });

  it("falla si faltan variables obligatorias cuando no existe ningún ADMIN", async () => {
    const deps = makeDeps();

    await expect(bootstrapInitialAdmin({}, deps)).rejects.toThrow();
    expect(deps.createAdmin).not.toHaveBeenCalled();
  });
});
