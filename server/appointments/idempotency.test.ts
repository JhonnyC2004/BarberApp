import { describe, expect, it } from "vitest";
import { bookingFingerprintHash, resolveRequestedServiceIds } from "./idempotency.js";
import { createAppointmentSchema, idempotencyKeySchema } from "./schemas.js";

const BARBER_ID = "barber-1";
const SERVICE_ID = "service-1";
const STARTS_AT = new Date("2027-01-01T14:00:00.000Z");

describe("bookingFingerprintHash", () => {
  it("es estable para el mismo payload normalizado a UTC", () => {
    const first = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: SERVICE_ID,
      startsAt: STARTS_AT,
    });
    const second = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: SERVICE_ID,
      startsAt: new Date("2027-01-01T09:00:00-05:00"),
    });

    const third = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: SERVICE_ID,
      startsAt: new Date("2027-01-01T14:00:00+00:00"),
    });

    expect(first).toBe(second);
    expect(first).toBe(third);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
  });

  it("cambia si cambia cualquier campo del payload", () => {
    const base = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: SERVICE_ID,
      startsAt: STARTS_AT,
    });

    expect(
      bookingFingerprintHash({
        barberId: "barber-2",
        serviceId: SERVICE_ID,
        startsAt: STARTS_AT,
      }),
    ).not.toBe(base);
    expect(
      bookingFingerprintHash({
        barberId: BARBER_ID,
        serviceId: "service-2",
        startsAt: STARTS_AT,
      }),
    ).not.toBe(base);
    expect(
      bookingFingerprintHash({
        barberId: BARBER_ID,
        serviceId: SERVICE_ID,
        startsAt: new Date(STARTS_AT.getTime() + 15 * 60_000),
      }),
    ).not.toBe(base);
  });

  it("resuelve serviceIds de forma canonica sin duplicados y mantiene el mismo hash (DC-2 / P-02)", () => {
    expect(resolveRequestedServiceIds({ serviceId: "svc-b" })).toEqual(["svc-b"]);
    expect(
      resolveRequestedServiceIds({ serviceId: "svc-b", serviceIds: ["svc-b", "svc-a", "svc-a"] }),
    ).toEqual(["svc-a", "svc-b"]);

    const single = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: "svc-a",
      startsAt: STARTS_AT,
    });
    const singleArray = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: "svc-a",
      serviceIds: ["svc-a"],
      startsAt: STARTS_AT,
    });
    const singleDup = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: "svc-a",
      serviceIds: ["svc-a", "svc-a"],
      startsAt: STARTS_AT,
    });
    expect(singleArray).toBe(single);
    expect(singleDup).toBe(single);

    const comboAB = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: "svc-a",
      serviceIds: ["svc-a", "svc-b"],
      startsAt: STARTS_AT,
    });
    const comboBA = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: "svc-b",
      serviceIds: ["svc-b", "svc-a"],
      startsAt: STARTS_AT,
    });
    const comboMixed = bookingFingerprintHash({
      barberId: BARBER_ID,
      serviceId: "svc-a",
      serviceIds: ["svc-b", "svc-a"],
      startsAt: STARTS_AT,
    });
    expect(comboBA).toBe(comboAB);
    expect(comboMixed).toBe(comboAB);
    expect(comboAB).not.toBe(single);
  });
});

describe("createAppointmentSchema", () => {
  it("acepta ISO 8601 con offset y transforma startsAt a Date", () => {
    const result = createAppointmentSchema.safeParse({
      barberId: BARBER_ID,
      serviceId: SERVICE_ID,
      startsAt: "2027-01-01T09:00:00-05:00",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.startsAt.toISOString()).toBe("2027-01-01T14:00:00.000Z");
    }
  });

  it("rechaza clientId y campos desconocidos", () => {
    const result = createAppointmentSchema.safeParse({
      barberId: BARBER_ID,
      serviceId: SERVICE_ID,
      startsAt: "2027-01-01T14:00:00Z",
      clientId: "otro-cliente",
    });

    expect(result.success).toBe(false);
  });

  it("hace trim en barberId y serviceId y rechaza vacios o fechas imposibles", () => {
    const trimmed = createAppointmentSchema.safeParse({
      barberId: `  ${BARBER_ID}  `,
      serviceId: `  ${SERVICE_ID}  `,
      startsAt: "2027-01-01T14:00:00Z",
    });
    expect(trimmed.success).toBe(true);
    if (trimmed.success) {
      expect(trimmed.data.barberId).toBe(BARBER_ID);
      expect(trimmed.data.serviceId).toBe(SERVICE_ID);
    }

    for (const bad of [
      { barberId: "   ", serviceId: SERVICE_ID, startsAt: "2027-01-01T14:00:00Z" },
      { barberId: BARBER_ID, serviceId: "", startsAt: "2027-01-01T14:00:00Z" },
      { barberId: 123, serviceId: SERVICE_ID, startsAt: "2027-01-01T14:00:00Z" },
      { barberId: BARBER_ID, serviceId: SERVICE_ID, startsAt: "2027-02-30T10:00:00Z" },
      { barberId: BARBER_ID, serviceId: SERVICE_ID },
    ]) {
      expect(createAppointmentSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("rechaza fechas sin offset o solo fecha", () => {
    for (const startsAt of ["2027-01-01T09:00:00", "2027-01-01"]) {
      const result = createAppointmentSchema.safeParse({
        barberId: BARBER_ID,
        serviceId: SERVICE_ID,
        startsAt,
      });
      expect(result.success).toBe(false);
    }
  });

  it("valida coherencia entre serviceId y serviceIds y formato de identificadores (P-02)", () => {
    expect(
      createAppointmentSchema.safeParse({
        barberId: BARBER_ID,
        serviceId: "svc-a",
        serviceIds: ["svc-b", "svc-a"],
        startsAt: "2027-01-01T14:00:00Z",
      }).success,
    ).toBe(true);

    // Incoherentes
    expect(
      createAppointmentSchema.safeParse({
        barberId: BARBER_ID,
        serviceId: "svc-a",
        serviceIds: ["svc-b"],
        startsAt: "2027-01-01T14:00:00Z",
      }).success,
    ).toBe(false);
    expect(
      createAppointmentSchema.safeParse({
        barberId: BARBER_ID,
        serviceId: "svc-c",
        serviceIds: ["svc-a", "svc-b"],
        startsAt: "2027-01-01T14:00:00Z",
      }).success,
    ).toBe(false);

    // Formato invalido o exceso de servicios
    for (const bad of [
      { barberId: "barber/bad", serviceId: "svc-a", startsAt: "2027-01-01T14:00:00Z" },
      { barberId: BARBER_ID, serviceId: "a\0b", startsAt: "2027-01-01T14:00:00Z" },
      {
        barberId: BARBER_ID,
        serviceId: "svc-a",
        serviceIds: ["svc-a", "svc/bad"],
        startsAt: "2027-01-01T14:00:00Z",
      },
      {
        barberId: BARBER_ID,
        serviceId: "s1",
        serviceIds: ["s1", "s2", "s3", "s4", "s5", "s6", "s7"],
        startsAt: "2027-01-01T14:00:00Z",
      },
      { barberId: BARBER_ID, serviceId: "x".repeat(101), startsAt: "2027-01-01T14:00:00Z" },
    ]) {
      expect(createAppointmentSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("idempotencyKeySchema", () => {
  it("hace trim y admite hasta 128 caracteres", () => {
    expect(idempotencyKeySchema.parse("  clave  ")).toBe("clave");
    expect(idempotencyKeySchema.parse("x".repeat(128))).toHaveLength(128);
  });

  it("rechaza vacia, no-string o mayor de 128 caracteres", () => {
    expect(idempotencyKeySchema.safeParse("").success).toBe(false);
    expect(idempotencyKeySchema.safeParse("   ").success).toBe(false);
    expect(idempotencyKeySchema.safeParse(123).success).toBe(false);
    expect(idempotencyKeySchema.safeParse("x".repeat(129)).success).toBe(false);
  });
});
