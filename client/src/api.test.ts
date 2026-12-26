import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiClientError, onUnauthorized } from "./api";

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function lastInit(): RequestInit {
  const call = fetchMock.mock.calls.at(-1);
  expect(call).toBeDefined();
  return call?.[1] ?? {};
}

function lastHeaders(): Headers {
  return new Headers(lastInit().headers);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  onUnauthorized(null);
  vi.unstubAllGlobals();
});

describe("cliente API de la UI cliente", () => {
  it("hace bootstrap con GET /api/me y usa credenciales same-origin", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ user: { id: "u1", name: "Ana", role: "CLIENT" } }));

    const response = await api.me();

    expect(response.user.role).toBe("CLIENT");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/me",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("consulta GET /api/config para obtener ventana de reserva y cancelación (DC-5)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        bookingHorizonDays: 45,
        minLeadMinutes: 90,
        cancellationWindowHours: 6,
      }),
    );

    const cfg = await api.config();

    expect(cfg).toEqual({
      bookingHorizonDays: 45,
      minLeadMinutes: 90,
      cancellationWindowHours: 6,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/config",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("envia el body JSON de registro/login con Content-Type", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ user: { id: "u1", name: "Ana", role: "CLIENT" } }, 201),
    );

    await api.register({ username: "ana", fullName: "Ana", password: "password123" });

    expect(lastInit().method).toBe("POST");
    expect(lastHeaders().get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(lastInit().body))).toEqual({
      username: "ana",
      fullName: "Ana",
      password: "password123",
    });
  });

  it("envia una Idempotency-Key distinta por intento de reserva", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ appointment: { id: "a1" } }, 201));
    const body = { barberId: "b1", serviceId: "s1", startsAt: "2027-01-05T14:00:00.000Z" };

    await api.createAppointment(body, "clave-1");
    await api.createAppointment(body, "clave-2");

    expect(lastHeaders().get("Idempotency-Key")).toBe("clave-2");
    expect(fetchMock.mock.calls[0]?.[1]).toBeDefined();
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Idempotency-Key")).toBe(
      "clave-1",
    );
    expect(JSON.parse(String(lastInit().body))).toEqual(body);
  });

  it("envia body JSON explicito en cancelacion, incluso sin motivo", async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ appointment: { id: "a1", status: "CANCELLED" } }),
    );

    await api.cancelAppointment("a1");
    expect(lastInit().method).toBe("POST");
    expect(lastHeaders().get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(lastInit().body))).toEqual({});

    await api.cancelAppointment("a1", "ya no puedo");
    expect(JSON.parse(String(lastInit().body))).toEqual({ reason: "ya no puedo" });
  });

  it("codifica los filtros de disponibilidad y el limite de listado", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ slots: [] }));

    await api.availability("barber 1", "s1", "2027-01-05");
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/availability?barberId=barber+1&serviceId=s1&date=2027-01-05",
    );

    fetchMock.mockResolvedValue(jsonResponse({ appointments: [], pagination: {} }));
    await api.appointments();
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/appointments?limit=50");

    fetchMock.mockResolvedValue(jsonResponse({ appointments: [], pagination: {} }));
    await api.appointments({ scope: "upcoming", order: "asc", limit: 50, offset: 0 });
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      "/api/appointments?limit=50&scope=upcoming&order=asc&offset=0",
    );

    fetchMock.mockResolvedValue(jsonResponse({ appointments: [], pagination: {} }));
    await api.appointments({ scope: "past", order: "desc", limit: 50, offset: 50 });
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      "/api/appointments?limit=50&scope=past&order=desc&offset=50",
    );

    const controller = new AbortController();
    fetchMock.mockResolvedValue(jsonResponse({ slots: [] }));
    await api.availability("b1", "s1", "2027-01-05", ["s1", "s2"], controller.signal);
    expect(fetchMock.mock.calls[4]?.[0]).toBe(
      "/api/availability?barberId=b1&serviceId=s1&date=2027-01-05&serviceIds=s1%2Cs2",
    );
    expect(fetchMock.mock.calls[4]?.[1]).toMatchObject({ signal: controller.signal });
  });

  it("traduce errores del API a ApiClientError con status y codigo", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: "SLOT_UNAVAILABLE", message: "Horario ocupado" } }, 409),
    );

    await expect(api.me()).rejects.toMatchObject({
      status: 409,
      code: "SLOT_UNAVAILABLE",
      message: "Horario ocupado",
    });
    await expect(api.me()).rejects.toBeInstanceOf(ApiClientError);
  });

  it("propaga el 401 de /api/me para que la UI muestre el login", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: "UNAUTHENTICATED", message: "No autenticado" } }, 401),
    );

    await expect(api.me()).rejects.toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
  });

  it("usa un code generico si el error no es JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>bad gateway</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    );

    await expect(api.services()).rejects.toMatchObject({
      status: 502,
      code: "REQUEST_FAILED",
      message: "HTTP 502",
    });
  });

  it("no envia Content-Type en lecturas sin body", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ services: [] }));

    await api.services();

    expect(lastHeaders().has("Content-Type")).toBe(false);
  });

  it("codifica el id de la cita al cancelar", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ appointment: { id: "a/b" } }));

    await api.cancelAppointment("a/b");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/appointments/a%2Fb/cancel");
  });

  it("cierra sesion con POST a sign-out y propaga el fallo", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));

    await api.logout();

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/auth/sign-out");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: "POST",
      credentials: "same-origin",
    });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(api.logout()).rejects.toMatchObject({ status: 500, code: "LOGOUT_FAILED" });
  });

  it("aviso central de 401 para volver al login y solo ante 401 (M-03)", async () => {
    const handler = vi.fn();
    onUnauthorized(handler);

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "VALIDATION_ERROR", message: "Datos invalidos" } }, 400),
    );
    await expect(api.appointments()).rejects.toBeInstanceOf(ApiClientError);
    expect(handler).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "UNAUTHENTICATED", message: "No autenticado" } }, 401),
    );
    await expect(api.appointments()).rejects.toBeInstanceOf(ApiClientError);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe("cliente API de la agenda del barbero (INC-13)", () => {
  it("pide la agenda por fecha de negocio con limite de 100", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ appointments: [], pagination: {} }));

    await api.agenda("2026-12-12");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/appointments?date=2026-12-12&limit=100");
    expect(lastInit().credentials).toBe("same-origin");
    expect(lastHeaders().has("Content-Type")).toBe(false);
  });

  it("codifica el id de la cita al cerrar y envia el estado elegido", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ appointment: { id: "a/b" } }));

    await api.closeAppointment("a/b", { status: "NO_SHOW" });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/appointments/a%2Fb/close");
    expect(lastInit().method).toBe("POST");
    expect(lastHeaders().get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(lastInit().body))).toEqual({ status: "NO_SHOW" });
  });

  it("expone CLOSE_TOO_EARLY como ApiClientError para refrescar la agenda", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: "CLOSE_TOO_EARLY", message: "Aun no" } }, 409),
    );

    await expect(api.closeAppointment("a1", { status: "COMPLETED" })).rejects.toMatchObject({
      status: 409,
      code: "CLOSE_TOO_EARLY",
    });
  });
});

describe("cliente API del panel admin (INC-14)", () => {
  it("preserva error.details del servidor en ApiClientError (D6)", async () => {
    const details = [
      { field: "appointments", message: "Cita c1 del barbero b1 (2027-01-05T14:00:00.000Z)" },
    ];
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: "APPOINTMENT_CONFLICT", message: "Conflicto", details } }, 409),
    );

    await expect(
      api.createBlock({
        barberId: "b1",
        startsAt: "2027-01-05T14:00:00.000Z",
        endsAt: "2027-01-05T15:00:00.000Z",
      }),
    ).rejects.toMatchObject({ code: "APPOINTMENT_CONFLICT", details });
  });

  it("lista staff y cambia el estado con PATCH, codificando el id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ users: [{ id: "u/1", role: "BARBER" }] }));
    const users = await api.adminUsers();
    expect(users.users[0]?.id).toBe("u/1");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/admin/users");

    fetchMock.mockResolvedValueOnce(jsonResponse({ user: { id: "u/1", status: "INACTIVE" } }));
    await api.updateUserStatus("u/1", "INACTIVE");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/admin/users/u%2F1/status");
    expect(lastInit().method).toBe("PATCH");
    expect(JSON.parse(String(lastInit().body))).toEqual({ status: "INACTIVE" });
  });

  it("compone la agenda global con pendingClose y limite", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ appointments: [], pagination: {} }));

    await api.adminAppointments({ date: "2026-12-13", pendingClose: true, limit: 100 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/appointments?limit=100&date=2026-12-13&pendingClose=true",
    );
  });

  it("envia {} explicito al reabrir y codifica el id", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ appointment: { id: "a/b", status: "CONFIRMED" } }));

    await api.reopenAppointment("a/b");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/appointments/a%2Fb/reopen");
    expect(JSON.parse(String(lastInit().body))).toEqual({});
  });

  it("gestiona bloqueos y servicios del admin sin parsear cuerpo en el DELETE", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ blocks: [] }));
    await api.blocks("b1");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/blocks?barberId=b1");

    fetchMock.mockResolvedValueOnce(jsonResponse({ blocks: [] }));
    await api.blocks();
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/blocks");

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.deleteBlock("b/1");
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/blocks/b%2F1");
    expect(lastInit().method).toBe("DELETE");

    fetchMock.mockResolvedValueOnce(jsonResponse({ services: [{ id: "s1", active: false }] }));
    const adminServices = await api.adminServices();
    expect(adminServices.services[0]?.active).toBe(false);

    fetchMock.mockResolvedValueOnce(jsonResponse({ service: { id: "s1", active: true } }));
    await api.updateService("s1", { active: true });
    expect(JSON.parse(String(lastInit().body))).toEqual({ active: true });
  });

  it("cubre los endpoints admin restantes con ruta, método y body correctos", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ service: { id: "s1" } }, 201));
    await api.createService({ name: "Corte", durationMin: 30, priceCents: 800 });
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/admin/services");
    expect(lastInit().method).toBe("POST");

    fetchMock.mockResolvedValueOnce(jsonResponse({ exception: { id: "e1" } }, 201));
    await api.createCalendarException({ date: "2026-12-25", closed: true });
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/admin/calendar-exceptions");

    fetchMock.mockResolvedValueOnce(jsonResponse({ exception: { id: "e1" } }));
    await api.updateCalendarException("e/1", {
      closed: false,
      openTime: "09:00",
      closeTime: "12:00",
    });
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/admin/calendar-exceptions/e%2F1");

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.deleteCalendarException("e/1");
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/admin/calendar-exceptions/e%2F1");
    expect(lastInit().method).toBe("DELETE");

    fetchMock.mockResolvedValueOnce(jsonResponse({ block: { id: "b1" } }, 201));
    await api.createBlock({
      barberId: "b1",
      startsAt: "2026-12-13T14:00:00.000Z",
      endsAt: "2026-12-13T15:00:00.000Z",
    });
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/blocks");

    fetchMock.mockResolvedValueOnce(jsonResponse({ block: { id: "b1" } }));
    await api.updateBlock("b1", { reason: "mantenimiento" });
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/blocks/b1");
    expect(JSON.parse(String(lastInit().body))).toEqual({ reason: "mantenimiento" });

    fetchMock.mockResolvedValueOnce(jsonResponse({ appointment: { id: "a1" } }));
    await api.reassignAppointment("a1", "b2");
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("/api/appointments/a1/reassign");
    expect(JSON.parse(String(lastInit().body))).toEqual({ barberId: "b2" });

    fetchMock.mockResolvedValueOnce(jsonResponse({ metrics: { period: "month" } }));
    await api.adminMetrics("month", "2026-12-19");
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe(
      "/api/admin/metrics?period=month&anchorDate=2026-12-19",
    );
  });
});
