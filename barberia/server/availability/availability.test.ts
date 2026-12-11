import { describe, expect, it } from "vitest";
import { zonedDateTimeToUtc } from "../calendar/calendar.js";
import {
  getAvailableSlots,
  type AvailabilityAppointment,
  type AvailabilityAppointmentStatus,
  type AvailabilityParams,
} from "./availability.js";

const TZ = "America/Guayaquil";
const DATE = "2026-12-11";
const BASE = { openTime: "08:00", closeTime: "17:00" };

function at(businessDate: string, time: string): Date {
  return zonedDateTimeToUtc(businessDate, time, TZ);
}

function localTime(instant: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
}

function appointment(
  status: AvailabilityAppointmentStatus,
  startsAt: Date,
  blockedUntil: Date,
): AvailabilityAppointment {
  return { status, startsAt, blockedUntil };
}

function params(overrides: Partial<AvailabilityParams> = {}): AvailabilityParams {
  return {
    date: DATE,
    timeZone: TZ,
    businessHours: BASE,
    exception: null,
    bufferMinutes: 5,
    durationMin: 30,
    appointments: [],
    blocks: [],
    window: { minLeadMinutes: 60, horizonDays: 30 },
    now: at("2026-12-10", "08:00"),
    ...overrides,
  };
}

function times(slots: ReturnType<typeof getAvailableSlots>): string[] {
  return slots.map((slot) => localTime(slot.startsAt));
}

describe("motor de disponibilidad", () => {
  it("genera la rejilla del dia base y exige que el buffer quepa antes del cierre", () => {
    const slots = getAvailableSlots(params());

    expect(slots).toHaveLength(34);
    expect(localTime(slots[0]!.startsAt)).toBe("08:00");
    expect(localTime(slots.at(-1)!.startsAt)).toBe("16:15");
    expect(localTime(slots.at(-1)!.endsAt)).toBe("16:45");
    expect(localTime(slots.at(-1)!.blockedUntil)).toBe("16:50");
    expect(times(slots)).not.toContain("16:30");
  });

  it("mantiene la rejilla en pasos de 15 minutos con duraciones 15 y 20", () => {
    const quarter = getAvailableSlots(params({ durationMin: 15 }));
    expect(localTime(quarter.at(-1)!.startsAt)).toBe("16:30");

    const twenty = getAvailableSlots(params({ durationMin: 20 }));
    expect(localTime(twenty[0]!.startsAt)).toBe("08:00");
    expect(localTime(twenty[0]!.endsAt)).toBe("08:20");
    expect(localTime(twenty[1]!.startsAt)).toBe("08:15");
    expect(localTime(twenty[1]!.endsAt)).toBe("08:35");
  });

  it("respeta la contiguidad de una cita con su buffer", () => {
    const slots = getAvailableSlots(
      params({
        durationMin: 25,
        appointments: [appointment("CONFIRMED", at(DATE, "10:00"), at(DATE, "10:35"))],
      }),
    );

    const slotsAt = times(slots);
    const before = slots.find((slot) => localTime(slot.startsAt) === "09:30");

    expect(before).toBeDefined();
    expect(localTime(before!.blockedUntil)).toBe("10:00");
    expect(slotsAt).toContain("09:30");
    expect(slotsAt).toContain("10:45");
    expect(slotsAt).not.toContain("09:45");
    expect(slotsAt).not.toContain("10:00");
    expect(slotsAt).not.toContain("10:30");
  });

  it("ignora las citas canceladas", () => {
    const slots = getAvailableSlots(
      params({
        appointments: [appointment("CANCELLED", at(DATE, "08:00"), at(DATE, "17:00"))],
      }),
    );

    expect(slots).toHaveLength(34);
    expect(localTime(slots[0]!.startsAt)).toBe("08:00");
  });

  it("recorta por solape los bloqueos parciales del inicio y del final del dia", () => {
    const leading = getAvailableSlots(
      params({
        blocks: [{ startsAt: at(DATE, "06:00"), endsAt: at(DATE, "09:00") }],
      }),
    );
    expect(localTime(leading[0]!.startsAt)).toBe("09:00");

    const touching = getAvailableSlots(
      params({
        blocks: [{ startsAt: at(DATE, "06:00"), endsAt: at(DATE, "08:00") }],
      }),
    );
    expect(touching).toHaveLength(34);
    expect(localTime(touching[0]!.startsAt)).toBe("08:00");

    const trailing = getAvailableSlots(
      params({
        blocks: [{ startsAt: at(DATE, "16:00"), endsAt: at(DATE, "17:00") }],
      }),
    );
    expect(localTime(trailing.at(-1)!.startsAt)).toBe("15:15");
    expect(times(trailing)).not.toContain("15:30");
  });

  it("no altera la manana por rangos que cruzan medianoche salvo solape real", () => {
    const midnight = getAvailableSlots(
      params({
        appointments: [
          appointment("CONFIRMED", at("2026-12-10", "23:30"), at("2026-12-11", "00:30")),
        ],
      }),
    );
    expect(midnight).toHaveLength(34);
    expect(localTime(midnight[0]!.startsAt)).toBe("08:00");

    const realOverlap = getAvailableSlots(
      params({
        appointments: [
          appointment("CONFIRMED", at("2026-12-10", "23:00"), at("2026-12-11", "08:20")),
        ],
      }),
    );
    expect(localTime(realOverlap[0]!.startsAt)).toBe("08:30");
  });

  it("devuelve lista vacia en feriado y ancla la rejilla a una apertura especial", () => {
    const closed = getAvailableSlots(
      params({ exception: { closed: true, openTime: null, closeTime: null } }),
    );
    expect(closed).toEqual([]);

    const lateOpening = getAvailableSlots(
      params({ exception: { closed: false, openTime: "10:00", closeTime: null } }),
    );
    expect(localTime(lateOpening[0]!.startsAt)).toBe("10:00");
    expect(localTime(lateOpening[1]!.startsAt)).toBe("10:15");
    expect(times(lateOpening)).not.toContain("08:00");
  });

  it("aplica el borde de anticipacion de forma inclusiva", () => {
    const now = at(DATE, "09:00");
    const slots = getAvailableSlots(params({ now }));

    expect(times(slots)).toContain("10:00");
    expect(times(slots)).not.toContain("09:45");
  });

  it("incluye el dia +30 y excluye el +31 (horizonte sobre startsAt)", () => {
    const now = at("2026-12-11", "08:00");
    const horizonInstant = now.getTime() + 30 * 24 * 60 * 60 * 1000;

    const day30 = getAvailableSlots(params({ date: "2027-01-10", now }));
    expect(day30.length).toBeGreaterThan(0);
    const last = day30.at(-1)!;
    expect(localTime(last.startsAt)).toBe("16:15");
    expect(last.blockedUntil.getTime()).toBeGreaterThan(horizonInstant);

    const day31 = getAvailableSlots(params({ date: "2027-01-11", now }));
    expect(day31).toEqual([]);
  });

  it("devuelve lista vacia para fechas pasadas por anticipacion", () => {
    const now = at("2026-12-11", "08:00");
    expect(getAvailableSlots(params({ date: "2026-12-10", now }))).toEqual([]);
  });

  it("respeta un cierre anticipado por excepcion", () => {
    const slots = getAvailableSlots(
      params({ exception: { closed: false, openTime: null, closeTime: "14:00" } }),
    );

    expect(localTime(slots.at(-1)!.startsAt)).toBe("13:15");
    expect(times(slots)).not.toContain("13:30");
  });

  it("permite el ultimo slot solo cuando blocked_until cabe exacto en el cierre", () => {
    const exact = getAvailableSlots(params({ durationMin: 15, bufferMinutes: 0 }));
    const last = exact.at(-1)!;
    expect(localTime(last.startsAt)).toBe("16:45");
    expect(last.blockedUntil.getTime()).toBe(at(DATE, "17:00").getTime());

    const withBuffer = getAvailableSlots(params({ durationMin: 15, bufferMinutes: 1 }));
    expect(localTime(withBuffer.at(-1)!.startsAt)).toBe("16:30");
    expect(times(withBuffer)).not.toContain("16:45");
  });

  it("mantiene la semantica semiabierta en ambos extremos de una cita", () => {
    // La cita ocupa [10:00, 10:35): el slot que termina 10:00 entra y el que empieza 10:35 entra.
    const slots = getAvailableSlots(
      params({
        durationMin: 25,
        appointments: [appointment("CONFIRMED", at(DATE, "10:00"), at(DATE, "10:35"))],
      }),
    );
    const timesAt = times(slots);
    expect(timesAt).toContain("09:30");
    expect(timesAt).toContain("10:45");
    expect(timesAt).not.toContain("10:30");
  });

  it("solo libera el cupo una cita CANCELLED", () => {
    for (const status of ["CONFIRMED", "COMPLETED", "NO_SHOW"] as const) {
      const slots = getAvailableSlots(
        params({
          appointments: [appointment(status, at(DATE, "08:00"), at(DATE, "09:00"))],
        }),
      );
      expect(localTime(slots[0]!.startsAt), status).toBe("09:00");
    }

    const cancelled = getAvailableSlots(
      params({
        appointments: [appointment("CANCELLED", at(DATE, "08:00"), at(DATE, "09:00"))],
      }),
    );
    expect(localTime(cancelled[0]!.startsAt)).toBe("08:00");
  });

  it("resta un bloqueo que cruza medianoche desde el dia anterior", () => {
    const slots = getAvailableSlots(
      params({
        blocks: [{ startsAt: at("2026-12-10", "23:00"), endsAt: at(DATE, "08:20") }],
      }),
    );

    expect(localTime(slots[0]!.startsAt)).toBe("08:30");
  });

  it("ignora un bloqueo que empieza justo en el cierre y vacia el dia si cubre todo el horario", () => {
    const afterClose = getAvailableSlots(
      params({ blocks: [{ startsAt: at(DATE, "17:00"), endsAt: at(DATE, "18:00") }] }),
    );
    expect(afterClose).toHaveLength(34);

    const fullDay = getAvailableSlots(
      params({ blocks: [{ startsAt: at(DATE, "00:00"), endsAt: at(DATE, "23:59") }] }),
    );
    expect(fullDay).toEqual([]);
  });

  it("aplica la anticipacion con precision de instante, no de minuto", () => {
    // now = 09:00:30 + 60 min = 10:00:30: el slot de 10:00 queda fuera por 30 s.
    const now = new Date(at(DATE, "09:00").getTime() + 30_000);
    const slots = getAvailableSlots(params({ now }));

    expect(times(slots)).not.toContain("10:00");
    expect(times(slots)).toContain("10:15");
  });

  it("con anticipacion 0 excluye los inicios ya pasados y conserva el actual", () => {
    const beforeOpen = getAvailableSlots(
      params({ window: { minLeadMinutes: 0, horizonDays: 30 }, now: at(DATE, "07:00") }),
    );
    expect(localTime(beforeOpen[0]!.startsAt)).toBe("08:00");

    const midDay = getAvailableSlots(
      params({ window: { minLeadMinutes: 0, horizonDays: 30 }, now: at(DATE, "08:10") }),
    );
    expect(localTime(midDay[0]!.startsAt)).toBe("08:15");
  });

  it("ancla el horizonte a la fecha de negocio de now, no a la fecha UTC", () => {
    // 2026-12-11T03:00Z es 2026-12-10 22:00 en Guayaquil: el dia +30 es 2027-01-09.
    const now = new Date("2026-12-11T03:00:00.000Z");
    expect(getAvailableSlots(params({ date: "2027-01-09", now })).length).toBeGreaterThan(0);
    expect(getAvailableSlots(params({ date: "2027-01-10", now }))).toEqual([]);
  });

  it("devuelve lista vacia si now ya paso el cierre o la duracion no cabe en el dia", () => {
    expect(getAvailableSlots(params({ now: at(DATE, "18:00") }))).toEqual([]);
    expect(getAvailableSlots(params({ durationMin: 600 }))).toEqual([]);
  });

  it("rechaza una fecha de negocio inexistente en vez de normalizarla", () => {
    expect(() => getAvailableSlots(params({ date: "2026-02-30" }))).toThrow(RangeError);
    expect(() => getAvailableSlots(params({ date: "10/12/2026" }))).toThrow(RangeError);
  });

  it("rechaza duraciones y buffers degenerados", () => {
    expect(() => getAvailableSlots(params({ durationMin: 0 }))).toThrow(RangeError);
    expect(() => getAvailableSlots(params({ durationMin: -15 }))).toThrow(RangeError);
    expect(() => getAvailableSlots(params({ durationMin: Number.NaN }))).toThrow(RangeError);
    expect(() => getAvailableSlots(params({ bufferMinutes: -1 }))).toThrow(RangeError);
    expect(() => getAvailableSlots(params({ bufferMinutes: Number.POSITIVE_INFINITY }))).toThrow(
      RangeError,
    );
  });
});
