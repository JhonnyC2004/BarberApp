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
