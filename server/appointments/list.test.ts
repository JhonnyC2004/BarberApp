import { AppointmentStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { zonedDateTimeToUtc } from "../calendar/calendar.js";
import {
  buildAppointmentWhere,
  type AppointmentListFilters,
  type AppointmentReader,
} from "./queries.js";

const TZ = "America/Guayaquil";
const NOW = new Date("2027-01-10T15:00:00.000Z");

function filters(overrides: Partial<AppointmentListFilters> = {}): AppointmentListFilters {
  return {
    now: NOW,
    timeZone: TZ,
    limit: 50,
    offset: 0,
    ...overrides,
  };
}

describe("buildAppointmentWhere (INC-11)", () => {
  it("todo lector filtra por propietario; solo ADMIN ve todas", () => {
    expect(buildAppointmentWhere({ role: "CLIENT", clientId: "c-1" }, filters())).toMatchObject({
      clientId: "c-1",
    });
    expect(buildAppointmentWhere({ role: "BARBER", barberId: "b-1" }, filters())).toMatchObject({
      barberId: "b-1",
    });

    const adminWhere = buildAppointmentWhere({ role: "ADMIN" }, filters());
    expect(adminWhere).not.toHaveProperty("clientId");
    expect(adminWhere).not.toHaveProperty("barberId");
  });

  it("convierte la fecha de negocio a un rango UTC semiabierto", () => {
    const where = buildAppointmentWhere({ role: "ADMIN" }, filters({ date: "2027-01-10" }));

    expect(where.startsAt).toEqual({
      gte: zonedDateTimeToUtc("2027-01-10", "00:00", TZ),
      lt: zonedDateTimeToUtc("2027-01-11", "00:00", TZ),
    });
  });

  it("pendingClose usa ends_at <= now y fuerza CONFIRMED (B8, sin buffer)", () => {
    const where = buildAppointmentWhere(
      { role: "ADMIN" },
      filters({ pendingClose: true, status: AppointmentStatus.CANCELLED }),
    );

    expect(where.status).toBe(AppointmentStatus.CONFIRMED);
    expect(where.endsAt).toEqual({ lte: NOW });
    expect(where).not.toHaveProperty("blockedUntil");
  });

  it("aplica status cuando no hay pendingClose", () => {
    const where = buildAppointmentWhere(
      { role: "CLIENT", clientId: "c-1" },
      filters({ status: AppointmentStatus.CANCELLED }),
    );

    expect(where.status).toBe(AppointmentStatus.CANCELLED);
    expect(where.endsAt).toBeUndefined();
  });

  it("combina propiedad, fecha y estado sin meter paginacion en el where", () => {
    const reader: AppointmentReader = { role: "BARBER", barberId: "b-1" };
    const where = buildAppointmentWhere(
      reader,
      filters({ date: "2027-01-10", status: AppointmentStatus.NO_SHOW, limit: 10, offset: 20 }),
    );

    expect(where).toMatchObject({
      barberId: "b-1",
      status: AppointmentStatus.NO_SHOW,
    });
    expect(where).not.toHaveProperty("take");
    expect(where).not.toHaveProperty("skip");
  });

  it("pendingClose=false no fuerza CONFIRMED ni ends_at", () => {
    const where = buildAppointmentWhere(
      { role: "ADMIN" },
      filters({ pendingClose: false, status: AppointmentStatus.NO_SHOW }),
    );

    expect(where.status).toBe(AppointmentStatus.NO_SHOW);
    expect(where.endsAt).toBeUndefined();
  });

  it("combina fecha de negocio y pendingClose en el mismo where", () => {
    const where = buildAppointmentWhere(
      { role: "ADMIN" },
      filters({ date: "2027-01-10", pendingClose: true }),
    );

    expect(where.startsAt).toEqual({
      gte: zonedDateTimeToUtc("2027-01-10", "00:00", TZ),
      lt: zonedDateTimeToUtc("2027-01-11", "00:00", TZ),
    });
    expect(where.status).toBe(AppointmentStatus.CONFIRMED);
    expect(where.endsAt).toEqual({ lte: NOW });
  });

  it("construye particion upcoming/past preservando el filtro de propietario (DC-1 / P-01)", () => {
    const upcoming = buildAppointmentWhere(
      { role: "CLIENT", clientId: "c-1" },
      filters({ scope: "upcoming" }),
    );
    expect(upcoming).toEqual({
      clientId: "c-1",
      AND: [{ status: AppointmentStatus.CONFIRMED, endsAt: { gt: NOW } }],
    });

    const past = buildAppointmentWhere(
      { role: "CLIENT", clientId: "c-1" },
      filters({ scope: "past", status: AppointmentStatus.CANCELLED }),
    );
    expect(past).toEqual({
      clientId: "c-1",
      AND: [
        { status: AppointmentStatus.CANCELLED },
        {
          OR: [{ status: { not: AppointmentStatus.CONFIRMED } }, { endsAt: { lte: NOW } }],
        },
      ],
    });
  });
});
