import { describe, expect, it } from "vitest";
import { formatZodIssues } from "../shared/validation.js";
import { createServiceSchema, MAX_PRICE_CENTS, updateServiceSchema } from "./schemas.js";

describe("schemas de servicios", () => {
  it("acepta un servicio valido y descarta campos desconocidos", () => {
    const result = createServiceSchema.safeParse({
      name: "Corte de cabello",
      durationMin: 30,
      priceCents: 800,
      id: "ignorado",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        name: "Corte de cabello",
        durationMin: 30,
        priceCents: 800,
      });
    }
  });

  it("acepta los limites de duracion 15 y 30", () => {
    for (const durationMin of [15, 30]) {
      expect(
        createServiceSchema.safeParse({ name: "Servicio", durationMin, priceCents: 500 }).success,
      ).toBe(true);
    }
  });

  it("rechaza duraciones fuera del rango 15-30", () => {
    for (const durationMin of [14, 31]) {
      const result = createServiceSchema.safeParse({
        name: "Servicio",
        durationMin,
        priceCents: 500,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const fields = formatZodIssues(result.error).map((detail) => detail.field);
        expect(fields).toContain("durationMin");
      }
    }
  });

  it("rechaza precios invalidos", () => {
    for (const priceCents of [-1, 10.5, MAX_PRICE_CENTS + 1]) {
      const result = createServiceSchema.safeParse({
        name: "Servicio",
        durationMin: 15,
        priceCents,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const fields = formatZodIssues(result.error).map((detail) => detail.field);
        expect(fields).toContain("priceCents");
      }
    }
  });

  it("exige al menos un campo en la actualizacion", () => {
    expect(updateServiceSchema.safeParse({}).success).toBe(false);
    expect(updateServiceSchema.safeParse({ active: false }).success).toBe(true);
    expect(updateServiceSchema.safeParse({ name: "Nuevo nombre" }).success).toBe(true);
  });

  it("normaliza el nombre con trim y rechaza vacios o solo espacios", () => {
    const trimmed = createServiceSchema.safeParse({
      name: "  Corte  ",
      durationMin: 15,
      priceCents: 500,
    });

    expect(trimmed.success).toBe(true);
    if (trimmed.success) {
      expect(trimmed.data.name).toBe("Corte");
    }

    for (const name of ["", "   "]) {
      const result = createServiceSchema.safeParse({ name, durationMin: 15, priceCents: 500 });
      expect(result.success).toBe(false);
      if (!result.success) {
        const fields = formatZodIssues(result.error).map((detail) => detail.field);
        expect(fields).toContain("name");
      }
    }
  });

  it("acepta el nombre de 80 caracteres y rechaza 81", () => {
    expect(
      createServiceSchema.safeParse({ name: "a".repeat(80), durationMin: 15, priceCents: 500 })
        .success,
    ).toBe(true);

    const tooLong = createServiceSchema.safeParse({
      name: "a".repeat(81),
      durationMin: 15,
      priceCents: 500,
    });

    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      const fields = formatZodIssues(tooLong.error).map((detail) => detail.field);
      expect(fields).toContain("name");
    }
  });

  it("rechaza tipos incorrectos en duracion, precio y active", () => {
    const bodies: Array<Record<string, unknown>> = [
      { name: "Servicio", durationMin: "30", priceCents: 500 },
      { name: "Servicio", durationMin: 15.5, priceCents: 500 },
      { name: "Servicio", durationMin: Number.NaN, priceCents: 500 },
      { name: "Servicio", durationMin: 15, priceCents: "500" },
      { name: "Servicio", durationMin: 15, priceCents: null },
      { name: "Servicio", durationMin: 15, priceCents: 500, active: "true" },
    ];

    for (const body of bodies) {
      expect(createServiceSchema.safeParse(body).success).toBe(false);
    }
  });

  it("acepta los limites de precio 0 y MAX y rechaza fuera de rango", () => {
    for (const priceCents of [0, MAX_PRICE_CENTS]) {
      expect(
        createServiceSchema.safeParse({ name: "Servicio", durationMin: 15, priceCents }).success,
      ).toBe(true);
    }

    for (const priceCents of [-1, MAX_PRICE_CENTS + 1]) {
      expect(
        createServiceSchema.safeParse({ name: "Servicio", durationMin: 15, priceCents }).success,
      ).toBe(false);
    }
  });

  it("exige los campos requeridos al crear", () => {
    const result = createServiceSchema.safeParse({});

    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = formatZodIssues(result.error).map((detail) => detail.field);
      expect(fields).toEqual(expect.arrayContaining(["name", "durationMin", "priceCents"]));
    }
  });

  it("rechaza nulos o solo claves desconocidas en la actualizacion", () => {
    expect(updateServiceSchema.safeParse({ name: null }).success).toBe(false);
    expect(updateServiceSchema.safeParse({ durationMin: null }).success).toBe(false);
    expect(updateServiceSchema.safeParse({ desconocido: 1 }).success).toBe(false);
  });
});
