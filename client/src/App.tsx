import { useEffect, useState } from "react";
import type { AuthUser } from "../../shared/contracts";
import { api, ApiClientError, onUnauthorized } from "./api";
import { NoticeLine } from "./components/Notice";
import { errorMessage } from "./errors";
import { AdminPanel } from "./views/admin/AdminPanel";
import { BarberAgenda } from "./views/BarberAgenda";
import { AuthForm } from "./views/AuthForm";
import { Booking } from "./views/Booking";
import { MyAppointments } from "./views/MyAppointments";

type View = "reserve" | "mine";

type AuthState =
  | { kind: "loading" }
  | { kind: "anonymous" }
  | { kind: "client"; user: AuthUser }
  | { kind: "barber"; user: AuthUser }
  | { kind: "admin"; user: AuthUser }
  | { kind: "other"; user: AuthUser }
  | { kind: "error"; message: string };

/** La vista la decide el rol de la sesión; el payload nunca fija el rol. */
function stateForUser(user: AuthUser): AuthState {
  if (user.role === "CLIENT") {
    return { kind: "client", user };
  }
  if (user.role === "BARBER") {
    return { kind: "barber", user };
  }
  if (user.role === "ADMIN") {
    return { kind: "admin", user };
  }
  return { kind: "other", user };
}

/**
 * En el arranque de la SPA (`GET /api/me`), un 401 significa simplemente que
 * no hay sesión activa y debe mostrarse el formulario de acceso, no una
 * pantalla de error.
 */
export function authStateFromBootstrapError(error: unknown): AuthState {
  if (error instanceof ApiClientError && error.status === 401) {
    return { kind: "anonymous" };
  }
  return { kind: "error", message: errorMessage(error, "No se pudo conectar", "auth") };
}

interface AppContentProps {
  auth: AuthState;
  view: View;
  refreshKey: number;
  onViewChange: (view: View) => void;
  onLogout: () => void;
  onAuthenticated: (user: AuthUser) => void;
  onBooked: () => void;
}

/** Presentacional: permite verificar por SSR cada ruta de rol sin ejecutar efectos. */
export function AppContent({
  auth,
  view,
  refreshKey,
  onViewChange,
  onLogout,
  onAuthenticated,
  onBooked,
}: AppContentProps) {
  if (auth.kind === "loading") {
    return (
      <main className="app">
        <p>Cargando...</p>
      </main>
    );
  }

  if (auth.kind === "error") {
    return (
      <main className="app">
        <h1>Barbería</h1>
        <NoticeLine notice={{ kind: "error", text: auth.message }} />
      </main>
    );
  }

  if (auth.kind === "anonymous") {
    return (
      <main className="app">
        <h1>Barbería</h1>
        <p>Reserva tu cita.</p>
        <AuthForm onAuthenticated={onAuthenticated} />
      </main>
    );
  }

  if (auth.kind === "other") {
    return (
      <main className="app">
        <h1>Barbería</h1>
        <p>Esta sección es solo para clientes. Sesión activa: {auth.user.name}.</p>
        <button type="button" onClick={onLogout}>
          Cerrar sesión
        </button>
      </main>
    );
  }

  // Ruta del admin: panel completo con logout, sin tabs de reserva ni agenda
  // del barbero (INC-14).
  if (auth.kind === "admin") {
    return (
      <main className="app">
        <header className="topbar">
          <h1>Barbería</h1>
          <span>Hola, {auth.user.name}</span>
          <button type="button" onClick={onLogout}>
            Cerrar sesión
          </button>
        </header>
        <AdminPanel adminId={auth.user.id} />
      </main>
    );
  }

  // Ruta del barbero: agenda propia y logout, sin tabs de reserva ni acciones
  // de administración (INC-13).
  if (auth.kind === "barber") {
    return (
      <main className="app">
        <header className="topbar">
          <h1>Barbería</h1>
          <span>Hola, {auth.user.name}</span>
          <button type="button" onClick={onLogout}>
            Cerrar sesión
          </button>
        </header>
        <BarberAgenda />
      </main>
    );
  }

  // Guarda de rol: solo una sesión CLIENT llega a las vistas de reserva.
  return (
    <main className="app">
      <header className="topbar">
        <h1>Barbería</h1>
        <span>Hola, {auth.user.name}</span>
        <button type="button" onClick={onLogout}>
          Cerrar sesión
        </button>
      </header>

      <nav className="tabs">
        <button
          type="button"
          className={view === "reserve" ? "active" : ""}
          onClick={() => onViewChange("reserve")}
        >
          Reservar
        </button>
        <button
          type="button"
          className={view === "mine" ? "active" : ""}
          onClick={() => onViewChange("mine")}
        >
          Mis citas
        </button>
      </nav>

      {view === "reserve" ? (
        <Booking onBooked={onBooked} />
      ) : (
        <MyAppointments refreshKey={refreshKey} />
      )}
    </main>
  );
}

export function App() {
  const [auth, setAuth] = useState<AuthState>({ kind: "loading" });
  const [view, setView] = useState<View>("reserve");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    // M-03: la sesion puede expirar o desactivarse en cualquier llamada.
    // El cliente HTTP avisa y la SPA vuelve al login de forma centralizada.
    onUnauthorized(() => {
      if (active) {
        setAuth((prev) => (prev.kind === "anonymous" ? prev : { kind: "anonymous" }));
      }
    });

    api
      .me()
      .then((session) => {
        if (!active) {
          return;
        }
        setAuth(stateForUser(session.user));
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setAuth(authStateFromBootstrapError(error));
      });

    return () => {
      active = false;
      onUnauthorized(null);
    };
  }, []);

  async function logout() {
    try {
      await api.logout();
    } catch {
      // Se limpia la UI aunque el servidor no responda al sign-out.
    }
    setAuth({ kind: "anonymous" });
  }

  return (
    <AppContent
      auth={auth}
      view={view}
      refreshKey={refreshKey}
      onViewChange={setView}
      onLogout={() => void logout()}
      onAuthenticated={(user) => setAuth(stateForUser(user))}
      onBooked={() => setRefreshKey((key) => key + 1)}
    />
  );
}
