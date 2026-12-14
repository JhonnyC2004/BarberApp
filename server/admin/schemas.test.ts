import { describe, expect, it } from "vitest";
import { adminUserIdParamsSchema, updateUserStatusSchema } from "./schemas.js";

describe("schemas del backend admin (INC-14/D1)", () => {
  it("acepta solo ACTIVE/INACTIVE y descarta campos extra", () => {
    expect(updateUserStatusSchema.safeParse({ status: "ACTIVE" }).success).toBe(true);
    expect(updateUserStatusSchema.safeParse({ status: "INACTIVE" }).success).toBe(true);
    expect(updateUserStatusSchema.safeParse({ status: "BANNED" }).success).toBe(false);
    expect(updateUserStatusSchema.safeParse({}).success).toBe(false);
    expect(updateUserStatusSchema.safeParse({ status: "ACTIVE", role: "ADMIN" }).success).toBe(
      false,
    );
  });

  it("valida el id de ruta sin admitir bytes raros", () => {
    expect(adminUserIdParamsSchema.safeParse({ id: "abc-123_XYZ" }).success).toBe(true);
    expect(adminUserIdParamsSchema.safeParse({ id: "a%00b" }).success).toBe(false);
    expect(adminUserIdParamsSchema.safeParse({ id: "" }).success).toBe(false);
  });

  it("rechaza estados en minúsculas, null y arreglos", () => {
    expect(updateUserStatusSchema.safeParse({ status: "active" }).success).toBe(false);
    expect(updateUserStatusSchema.safeParse({ status: null }).success).toBe(false);
    expect(updateUserStatusSchema.safeParse({ status: ["ACTIVE"] }).success).toBe(false);
  });

  it("aplica strict a los params, recorta y limita la longitud", () => {
    expect(adminUserIdParamsSchema.parse({ id: " abc " })).toEqual({ id: "abc" });
    expect(adminUserIdParamsSchema.safeParse({ id: "abc", extra: 1 }).success).toBe(false);
    expect(adminUserIdParamsSchema.safeParse({ id: "a b" }).success).toBe(false);
    expect(adminUserIdParamsSchema.safeParse({ id: "a".repeat(129) }).success).toBe(false);
  });
});
