import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AuthUser } from "../../shared/contracts";
import { ApiClientError } from "./api";
import { App, AppContent, authStateFromBootstrapError } from "./App";

const barber: AuthUser = {
  id: "barber-1",
  username: "barbero1",
  name: "Carlos",
  role: "BARBER",
};

const client: AuthUser = {
  id: "client-1",
  username: "cliente1",
  name: "Ana",
  role: "CLIENT",
};

const admin: AuthUser = {
  id: "admin-1",
  username: "admin1",
  name: "Patricia",
  role: "ADMIN",
};

function renderAppContent(auth: Parameters<typeof AppContent>[0]["auth"]): string {
  return renderToString(
    <AppContent
      auth={auth}
      view="reserve"
      refreshKey={0}
      onViewChange={() => {}}
      onLogout={() => {}}
      onAuthenticated={() => {}}
      onBooked={() => {}}
    />,
  );
}

// Smoke de componente sin DOM: en SSR no corren los efectos, asi que se
// verifica el estado inicial y cada ruta de rol sin tocar la API.
describe("App (smoke de componente)", () => {
  it("renderiza el estado inicial de carga sin ejecutar efectos", () => {
    const html = renderToString(<App />);

    expect(html).toContain("Cargando...");
  });

  it("muestra la agenda del barbero con sesion y logout, sin tabs de reserva", () => {
    const html = renderAppContent({ kind: "barber", user: barber });

    // SSR separa los nodos de texto con `<!-- -->`: se aserta por partes.
    expect(html).toContain("Hola,");
    expect(html).toContain("Carlos");
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain("Mi agenda");
    expect(html).toContain("Solo pendientes de cierre");
    expect(html).not.toContain(">Reservar<");
    expect(html).not.toContain(">Mis citas<");
    expect(html).not.toContain("Registrarme");
  });

  it("mantiene el formulario de acceso para una sesión anónima", () => {
    const html = renderAppContent({ kind: "anonymous" });

    expect(html).toContain("Registrarme");
    expect(html).toContain("Ingresar");
    expect(html).not.toContain("Mi agenda");
    expect(html).not.toContain("Cerrar sesión");
  });

  it("no deja entrar a la agenda del barbero sin sesión de barbero", () => {
    for (const auth of [
      { kind: "anonymous" as const },
      { kind: "client" as const, user: client },
      { kind: "other" as const, user: admin },
    ]) {
      expect(renderAppContent(auth)).not.toContain("Mi agenda");
    }
  });

  it("mantiene las tabs de reserva solo para el cliente y renderiza el wizard 1/4 sin estilos inline", () => {
    const reserveHtml = renderAppContent({ kind: "client", user: client });

    expect(reserveHtml).toContain(">Reservar<");
    expect(reserveHtml).toContain(">Mis citas<");
    expect(reserveHtml).toContain("Paso 1/4");
    expect(reserveHtml).not.toContain("Mi agenda");
    expect(reserveHtml).not.toContain("style=");

    const mineHtml = renderToString(
      <AppContent
        auth={{ kind: "client", user: client }}
        view="mine"
        refreshKey={0}
        onViewChange={() => {}}
        onLogout={() => {}}
        onAuthenticated={() => {}}
        onBooked={() => {}}
      />,
    );
    expect(mineHtml).toContain("Mis citas");
    expect(mineHtml).toContain("Cancelación hasta 4 h antes");
    expect(mineHtml).not.toContain("style=");

    // I-02 / I-03: ambas vistas siguen montadas con atributo hidden y propagan publicConfig.
    const customConfigHtml = renderToString(
      <AppContent
        auth={{ kind: "client", user: client }}
        view="mine"
        refreshKey={0}
        publicConfig={{ bookingHorizonDays: 45, minLeadMinutes: 90, cancellationWindowHours: 6 }}
        onViewChange={() => {}}
        onLogout={() => {}}
        onAuthenticated={() => {}}
        onBooked={() => {}}
      />,
    );
    expect(customConfigHtml).toContain("Cancelación hasta 6 h antes");
    expect(customConfigHtml).toContain("hidden");
  });

  it("muestra el panel admin para ADMIN, sin tabs de cliente ni agenda del barbero", () => {
    const html = renderAppContent({ kind: "admin", user: admin });

    expect(html).toContain("Patricia");
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain("Panel de administración");
    expect(html).toContain("Métricas del negocio");
    expect(html).toContain(">Resumen<");
    expect(html).toContain(">Clientes<");
    expect(html).toContain(">Staff<");
    expect(html).toContain(">Gastos<");
    expect(html).toContain(">Horarios<");
    expect(html).not.toContain("Mi agenda");
    expect(html).not.toContain(">Reservar<");
  });

  it("no expone el panel admin a una sesion que no sea ADMIN", () => {
    const html = renderAppContent({ kind: "barber", user: barber });

    expect(html).not.toContain("Panel de administración");
    expect(html).toContain("Mi agenda");
  });

  it("mantiene la vista segura para roles no reconocidos", () => {
    const html = renderAppContent({ kind: "other", user: admin });

    expect(html).toContain("Patricia");
    expect(html).not.toContain("Mi agenda");
    expect(html).not.toContain("Panel de administración");
    expect(html).not.toContain(">Reservar<");
  });

  it("convierte el 401 del bootstrap (/api/me) en estado anónimo para mostrar el login", () => {
    const unauth = new ApiClientError(401, "UNAUTHENTICATED", "No autenticado");
    expect(authStateFromBootstrapError(unauth)).toEqual({ kind: "anonymous" });

    const serverDown = new ApiClientError(503, "SERVICE_UNAVAILABLE", "Servicio no disponible");
    expect(authStateFromBootstrapError(serverDown)).toEqual({
      kind: "error",
      message: "Servicio no disponible",
    });

    expect(authStateFromBootstrapError(new TypeError("Failed to fetch"))).toEqual({
      kind: "error",
      message: "No se pudo conectar",
    });
  });

  it("muestra el botón Reintentar en el error de arranque cuando recibe onRetry (I-04)", () => {
    const html = renderToString(
      <AppContent
        auth={{ kind: "error", message: "Servicio no disponible" }}
        view="reserve"
        refreshKey={0}
        onViewChange={() => {}}
        onLogout={() => {}}
        onAuthenticated={() => {}}
        onBooked={() => {}}
        onRetry={() => {}}
      />,
    );

    expect(html).toContain("Error de conexión");
    expect(html).toContain("Servicio no disponible");
    expect(html).toContain("Reintentar");
    expect(html).toContain("min-h-11");
    expect(html).not.toContain("style=");
  });
});
