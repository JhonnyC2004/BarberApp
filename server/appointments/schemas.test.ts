import { describe, expect, it } from "vitest";
import {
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
