import { useEffect, useState } from "react";
import type { AuthUser } from "../../shared/contracts";
import { api, onUnauthorized } from "./api";
import { NoticeLine } from "./components/Notice";
import { errorMessage } from "./errors";
import { AuthForm } from "./views/AuthForm";
import { Booking } from "./views/Booking";
import { MyAppointments } from "./views/MyAppointments";

type View = "reserve" | "mine";

type AuthState =
  | { kind: "loading" }
  | { kind: "anonymous" }
  | { kind: "client"; user: AuthUser }
  | { kind: "other"; user: AuthUser }
  | { kind: "error"; message: string };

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
        setAuth({ kind: "anonymous" });
      }
    });

    api
      .me()
      .then((session) => {
        if (!active) {
          return;
        }
        setAuth(
          session.user.role === "CLIENT"
            ? { kind: "client", user: session.user }
            : { kind: "other", user: session.user },
        );
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setAuth({ kind: "error", message: errorMessage(error, "No se pudo conectar", "auth") });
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
        <AuthForm
          onAuthenticated={(user) =>
            setAuth(user.role === "CLIENT" ? { kind: "client", user } : { kind: "other", user })
          }
        />
      </main>
    );
  }

  if (auth.kind === "other") {
    return (
      <main className="app">
        <h1>Barbería</h1>
        <p>Esta sección es solo para clientes. Sesión activa: {auth.user.name}.</p>
        <button type="button" onClick={() => void logout()}>
          Cerrar sesión
        </button>
      </main>
    );
  }

  // Guarda de rol: solo una sesión CLIENT llega a las vistas de reserva.
  return (
    <main className="app">
      <header className="topbar">
        <h1>Barbería</h1>
        <span>Hola, {auth.user.name}</span>
        <button type="button" onClick={() => void logout()}>
          Cerrar sesión
        </button>
      </header>

      <nav className="tabs">
        <button
          type="button"
          className={view === "reserve" ? "active" : ""}
          onClick={() => setView("reserve")}
        >
          Reservar
        </button>
        <button
          type="button"
          className={view === "mine" ? "active" : ""}
          onClick={() => setView("mine")}
        >
          Mis citas
        </button>
      </nav>

      {view === "reserve" ? (
        <Booking onBooked={() => setRefreshKey((key) => key + 1)} />
      ) : (
        <MyAppointments refreshKey={refreshKey} />
      )}
    </main>
  );
}
