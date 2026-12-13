import type { AppointmentStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  canCancelFrom,
  canCloseAt,
  canCloseFrom,
  canReassignFrom,
  canReopenFrom,
  canTransition,
  closeEarliestAt,
  isFuture,
  isWithinCancellationWindow,
  occupiesSlot,
} from "./status.js";

const HOUR = 60 * 60 * 1000;
const START = new Date("2027-01-05T14:00:00.000Z");
const ENDS = new Date(START.getTime() + 30 * 60_000);

describe("maquina de estados de citas", () => {
  it("CONFIRMED puede cancelarse, cerrarse y reasignarse", () => {
    for (const to of ["CANCELLED", "COMPLETED", "NO_SHOW"] as const) {
      expect(canTransition("CONFIRMED", to)).toBe(true);
    }
    expect(canCancelFrom("CONFIRMED")).toBe(true);
    expect(canCloseFrom("CONFIRMED")).toBe(true);
    expect(canReassignFrom("CONFIRMED")).toBe(true);
    expect(canReopenFrom("CONFIRMED")).toBe(false);
  });

  it("CANCELLED es terminal", () => {
    for (const to of ["CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW"] as const) {
      expect(canTransition("CANCELLED", to)).toBe(false);
    }
    expect(canCancelFrom("CANCELLED")).toBe(false);
    expect(canCloseFrom("CANCELLED")).toBe(false);
    expect(canReopenFrom("CANCELLED")).toBe(false);
    expect(canReassignFrom("CANCELLED")).toBe(false);
  });

  it("COMPLETED y NO_SHOW solo revierten a CONFIRMED", () => {
    for (const status of ["COMPLETED", "NO_SHOW"] as const satisfies readonly AppointmentStatus[]) {
      expect(canTransition(status, "CONFIRMED")).toBe(true);
      expect(canTransition(status, "CANCELLED")).toBe(false);
      expect(canCancelFrom(status)).toBe(false);
      expect(canCloseFrom(status)).toBe(false);
      expect(canReassignFrom(status)).toBe(false);
      expect(canReopenFrom(status)).toBe(true);
    }
  });

  it("solo CANCELLED libera el cupo (B7 / ADR-0002)", () => {
    expect(occupiesSlot("CANCELLED")).toBe(false);
    for (const status of ["CONFIRMED", "COMPLETED", "NO_SHOW"] as const) {
      expect(occupiesSlot(status)).toBe(true);
    }
  });
});

describe("ventana de cancelacion", () => {
  it("el borde es inclusivo", () => {
    const deadline = new Date(START.getTime() - 4 * HOUR);

    expect(isWithinCancellationWindow({ now: deadline, startsAt: START, windowHours: 4 })).toBe(
      true,
    );
    expect(
      isWithinCancellationWindow({
        now: new Date(deadline.getTime() - 1),
        startsAt: START,
        windowHours: 4,
      }),
    ).toBe(true);
    expect(
      isWithinCancellationWindow({
        now: new Date(deadline.getTime() + 1),
        startsAt: START,
        windowHours: 4,
      }),
    ).toBe(false);
  });

  it("usa windowHours configurable y rechaza cancelar despues del inicio", () => {
    expect(
      isWithinCancellationWindow({
        now: new Date(START.getTime() - 8 * HOUR),
        startsAt: START,
        windowHours: 8,
      }),
    ).toBe(true);
    expect(
      isWithinCancellationWindow({
        now: new Date(START.getTime() - 4 * HOUR),
        startsAt: START,
        windowHours: 8,
      }),
    ).toBe(false);
    expect(
      isWithinCancellationWindow({
        now: new Date(START.getTime() + HOUR),
        startsAt: START,
        windowHours: 0,
      }),
    ).toBe(false);
  });
});

describe("politica de cierre", () => {
  it("COMPLETED exige ahora >= endsAt", () => {
    expect(closeEarliestAt("COMPLETED", START, ENDS)).toBe(ENDS);
    expect(
      canCloseAt({
        target: "COMPLETED",
        now: new Date(ENDS.getTime() - 1),
        startsAt: START,
        endsAt: ENDS,
      }),
    ).toBe(false);
    expect(canCloseAt({ target: "COMPLETED", now: ENDS, startsAt: START, endsAt: ENDS })).toBe(
      true,
    );
  });

  it("NO_SHOW exige ahora >= startsAt", () => {
    expect(closeEarliestAt("NO_SHOW", START, ENDS)).toBe(START);
    expect(
      canCloseAt({
        target: "NO_SHOW",
        now: new Date(START.getTime() - 1),
        startsAt: START,
        endsAt: ENDS,
      }),
    ).toBe(false);
    expect(canCloseAt({ target: "NO_SHOW", now: START, startsAt: START, endsAt: ENDS })).toBe(true);
  });
});

describe("politica de reasignacion", () => {
  it("exige startsAt estrictamente mayor que now (B6)", () => {
    const now = new Date("2027-01-05T13:00:00.000Z");

    expect(isFuture(START, now)).toBe(true);
    expect(isFuture(new Date(now.getTime() + 1), now)).toBe(true);
    expect(isFuture(now, now)).toBe(false);
    expect(isFuture(new Date(now.getTime() - 1), now)).toBe(false);
  });
});
