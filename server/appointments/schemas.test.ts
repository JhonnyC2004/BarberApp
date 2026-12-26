import { describe, expect, it } from "vitest";
import {
  appointmentIdParamsSchema,
  appointmentQuerySchema,
  cancelAppointmentSchema,
  closeAppointmentSchema,
  reassignAppointmentSchema,
  reopenAppointmentSchema,
} from "./schemas.js";

describe("schemas de transiciones de estado", () => {
  it("cancel admite un reason opcional con trim y rechaza campos desconocidos", () => {
    const empty = cancelAppointmentSchema.safeParse({});
    expect(empty.success).toBe(true);
    if (empty.success) {
      expect(empty.data.reason).toBeUndefined();
    }

    const withReason = cancelAppointmentSchema.safeParse({ reason: "  cliente se mudo  " });
    expect(withReason.success).toBe(true);
    if (withReason.success) {
      expect(withReason.data.reason).toBe("cliente se mudo");
    }

    expect(cancelAppointmentSchema.safeParse({ status: "CANCELLED" }).success).toBe(false);
    expect(cancelAppointmentSchema.safeParse({ reason: "x".repeat(201) }).success).toBe(false);
    expect(cancelAppointmentSchema.safeParse({ reason: 42 }).success).toBe(false);
  });

  it("close solo admite COMPLETED o NO_SHOW y es estricto", () => {
    for (const status of ["COMPLETED", "NO_SHOW"] as const) {
      expect(closeAppointmentSchema.safeParse({ status }).success).toBe(true);
    }

    expect(closeAppointmentSchema.safeParse({ status: "CANCELLED" }).success).toBe(false);
    expect(closeAppointmentSchema.safeParse({ status: "CONFIRMED" }).success).toBe(false);
    expect(closeAppointmentSchema.safeParse({}).success).toBe(false);
    expect(
      closeAppointmentSchema.safeParse({ status: "COMPLETED", barberId: "otro" }).success,
    ).toBe(false);
  });

  it("reopen rechaza cualquier payload (sin mass-assignment)", () => {
    expect(reopenAppointmentSchema.safeParse({}).success).toBe(true);
    expect(reopenAppointmentSchema.safeParse({ status: "CONFIRMED" }).success).toBe(false);
    expect(reopenAppointmentSchema.safeParse({ barberId: "otro" }).success).toBe(false);
  });

  it("reassign exige barberId no vacio y rechaza campos desconocidos", () => {
    const parsed = reassignAppointmentSchema.safeParse({ barberId: "  barber-2  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.barberId).toBe("barber-2");
    }

    for (const bad of [
      {},
      { barberId: "   " },
      { barberId: 42 },
      { barberId: "barber-2", status: "CONFIRMED" },
    ]) {
      expect(reassignAppointmentSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("appointmentQuerySchema (INC-11)", () => {
  it("aplica defaults de paginacion y coerciona los parametros", () => {
    const parsed = appointmentQuerySchema.safeParse({});
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        limit: 50,
        offset: 0,
        order: "asc",
        scope: undefined,
        date: undefined,
        status: undefined,
        pendingClose: undefined,
      });
    }

    const explicit = appointmentQuerySchema.safeParse({
      limit: "100",
      offset: "7",
      order: "desc",
      scope: "past",
    });
    expect(explicit.success).toBe(true);
    if (explicit.success) {
      expect(explicit.data.limit).toBe(100);
      expect(explicit.data.offset).toBe(7);
      expect(explicit.data.order).toBe("desc");
      expect(explicit.data.scope).toBe("past");
    }
  });

  it("transforma pendingClose y rechaza combinarlo con status o scope", () => {
    expect(appointmentQuerySchema.parse({ pendingClose: "true" }).pendingClose).toBe(true);
    expect(appointmentQuerySchema.parse({ pendingClose: "false" }).pendingClose).toBe(false);

    expect(
      appointmentQuerySchema.safeParse({ pendingClose: "true", status: "CONFIRMED" }).success,
    ).toBe(false);
    expect(
      appointmentQuerySchema.safeParse({ pendingClose: "true", scope: "upcoming" }).success,
    ).toBe(false);
  });

  it("rechaza limites, fechas, estados, orden, scope y campos desconocidos", () => {
    for (const bad of [
      { limit: "0" },
      { limit: "101" },
      { limit: "abc" },
      { offset: "-1" },
      { date: "2026-02-30" },
      { date: "10/12/2026" },
      { status: "PENDING" },
      { pendingClose: "yes" },
      { order: "random" },
      { scope: "all" },
      { unexpected: "1" },
    ]) {
      expect(appointmentQuerySchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("appointmentIdParamsSchema (INC-11)", () => {
  it("acepta ids no UUID para poder responder 404 y rechaza vacios o largos", () => {
    expect(appointmentIdParamsSchema.safeParse({ id: "no-existe" }).success).toBe(true);
    expect(appointmentIdParamsSchema.safeParse({ id: "  abc  " }).success).toBe(true);
    expect(appointmentIdParamsSchema.safeParse({ id: "" }).success).toBe(false);
    expect(appointmentIdParamsSchema.safeParse({ id: "x".repeat(129) }).success).toBe(false);
    expect(appointmentIdParamsSchema.safeParse({ id: "abc", extra: "1" }).success).toBe(false);
  });

  it("rechaza ids con bytes NUL u otros caracteres no permitidos (M-04)", () => {
    for (const id of ["a\u0000b", "%FF", "a/b", "a.b", "a b", "a?b"]) {
      expect(appointmentIdParamsSchema.safeParse({ id }).success, id).toBe(false);
    }
  });
});
