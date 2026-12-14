import { describe, expect, it } from "vitest";
import type { AppointmentStatusDto } from "../../shared/contracts";
import { canCloseAt, isPendingClose, type CloseTarget } from "./agenda";

type AppointmentWindow = {
  status: AppointmentStatusDto;
  startsAt: string;
  endsAt: string;
};

function appointment(
  status: AppointmentStatusDto,
  startsAt: string,
  endsAt: string,
): AppointmentWindow {
  return { status, startsAt, endsAt };
}

const startsAt = "2026-12-12T14:00:00.000Z";
const endsAt = "2026-12-12T14:30:00.000Z";

describe("isPendingClose (B8, filtro puro de la agenda del barbero)", () => {
  it("solo CONFIRMED con endsAt <= now, con el borde inclusive", () => {
    const item = appointment("CONFIRMED", startsAt, endsAt);

    expect(isPendingClose(item, new Date("2026-12-12T14:29:59.999Z"))).toBe(false);
    expect(isPendingClose(item, new Date("2026-12-12T14:30:00.000Z"))).toBe(true);
    expect(isPendingClose(item, new Date("2026-12-12T15:00:00.000Z"))).toBe(true);
  });

  it("descarta estados terminales aunque ya pasó el fin", () => {
    const now = new Date("2026-12-12T15:00:00.000Z");

    expect(isPendingClose(appointment("COMPLETED", startsAt, endsAt), now)).toBe(false);
    expect(isPendingClose(appointment("NO_SHOW", startsAt, endsAt), now)).toBe(false);
    expect(isPendingClose(appointment("CANCELLED", startsAt, endsAt), now)).toBe(false);
  });

  it("usa endsAt y no deja hueco por buffer (blockedUntil no interviene)", () => {
    const item = appointment("CONFIRMED", startsAt, "2026-12-12T15:00:00.000Z");

    expect(isPendingClose(item, new Date("2026-12-12T14:35:00.000Z"))).toBe(false);
    expect(isPendingClose(item, new Date("2026-12-12T15:00:00.000Z"))).toBe(true);
  });
});

describe("canCloseAt (B5, habilitación visual de cierre)", () => {
  it("NO_SHOW se habilita desde startsAt", () => {
    const item = appointment("CONFIRMED", startsAt, endsAt);

    expect(canCloseAt(item, "NO_SHOW", new Date("2026-12-12T13:59:59.999Z"))).toBe(false);
    expect(canCloseAt(item, "NO_SHOW", new Date("2026-12-12T14:00:00.000Z"))).toBe(true);
    expect(canCloseAt(item, "NO_SHOW", new Date("2026-12-12T15:00:00.000Z"))).toBe(true);
  });

  it("COMPLETED se habilita desde endsAt", () => {
    const item = appointment("CONFIRMED", startsAt, endsAt);

    expect(canCloseAt(item, "COMPLETED", new Date("2026-12-12T14:00:00.000Z"))).toBe(false);
    expect(canCloseAt(item, "COMPLETED", new Date("2026-12-12T14:29:59.999Z"))).toBe(false);
    expect(canCloseAt(item, "COMPLETED", new Date("2026-12-12T14:30:00.000Z"))).toBe(true);
  });

  it("cada objetivo evalúa su umbral propio", () => {
    const item = appointment("CONFIRMED", startsAt, endsAt);
    const entreMedias = new Date("2026-12-12T14:15:00.000Z");
    const target: CloseTarget = "NO_SHOW";

    expect(canCloseAt(item, target, entreMedias)).toBe(true);
    expect(canCloseAt(item, "COMPLETED", entreMedias)).toBe(false);
  });

  it("una fecha inválida del servidor nunca habilita el cierre ni marca pendiente", () => {
    const rota = appointment("CONFIRMED", "no-es-fecha", "no-es-fecha");
    const now = new Date("2026-12-12T15:00:00.000Z");

    expect(isPendingClose(rota, now)).toBe(false);
    expect(canCloseAt(rota, "NO_SHOW", now)).toBe(false);
    expect(canCloseAt(rota, "COMPLETED", now)).toBe(false);
  });

  it("no mira el estado: es solo ayuda visual, el servidor manda", () => {
    const cerrada = appointment("COMPLETED", startsAt, endsAt);

    expect(canCloseAt(cerrada, "COMPLETED", new Date("2026-12-12T15:00:00.000Z"))).toBe(true);
  });
});
