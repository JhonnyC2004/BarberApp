import { CalendarDays, LogOut, Scissors } from "lucide-react";
import { useEffect, useState } from "react";
import type { AuthUser } from "../../shared/contracts";
import { api, ApiClientError, onUnauthorized } from "./api";
import { barberInitials, getShopConfig } from "./booking";
import { Alert, Button, Spinner } from "./components/ui";
import { errorMessage } from "./errors";
import { AdminPanel } from "./views/admin/AdminPanel";
import { AuthForm } from "./views/AuthForm";
import { BarberAgenda } from "./views/BarberAgenda";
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

interface TopBarProps {
  shopName: string;
  userName?: string;
  onLogout?: () => void;
}

function TopBar({ shopName, userName, onLogout }: TopBarProps) {
  return (
    <header className="mb-5 border-b border-brand-border bg-brand-white">
      <div className="flex h-1 w-full">
        <span className="w-1/2 bg-brand-blue" />
        <span className="w-1/2 bg-brand-red" />
      </div>
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-ink text-xs font-black tracking-tight text-brand-white"
          >
            {barberInitials(shopName)}
          </span>
          <h1 className="m-0 truncate text-lg font-black tracking-tight text-brand-ink">
            {shopName}
          </h1>
        </div>
        {userName && onLogout && (
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-medium text-brand-ink/80">Hola, {userName}</span>
            <Button variant="secondary" size="sm" onClick={onLogout}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </Button>
          </div>
        )}
      </div>
    </header>
  );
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
  const { shopName } = getShopConfig();

  if (auth.kind === "loading") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} />
        <main className="mx-auto flex max-w-md justify-center px-4 py-12">
          <Spinner size="md" label="Cargando..." />
        </main>
      </div>
    );
  }

  if (auth.kind === "error") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} />
        <main className="mx-auto max-w-md px-4 pb-10">
          <Alert variant="error" title="Error de conexión">
            {auth.message}
          </Alert>
        </main>
      </div>
    );
  }

  if (auth.kind === "anonymous") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} />
        <main className="mx-auto max-w-md space-y-4 px-4 pb-10">
          <div className="space-y-1">
            <h2 className="m-0 text-2xl font-black uppercase tracking-tight text-brand-ink">
              Reserva tu cita
            </h2>
            <p className="m-0 text-sm text-brand-ink/70">
              Ingresa o crea tu cuenta en segundos para elegir barbero y horario.
            </p>
          </div>
          <AuthForm onAuthenticated={onAuthenticated} />
        </main>
      </div>
    );
  }

  if (auth.kind === "other") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} userName={auth.user.name} onLogout={onLogout} />
        <main className="mx-auto max-w-md px-4 pb-10">
          <Alert variant="info">
            Esta sección es solo para clientes. Sesión activa: {auth.user.name}.
          </Alert>
        </main>
      </div>
    );
  }

  // Ruta del admin: panel completo con logout, sin tabs de reserva ni agenda
  // del barbero (INC-14).
  if (auth.kind === "admin") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} userName={auth.user.name} onLogout={onLogout} />
        <main className="mx-auto max-w-4xl px-4 pb-12">
          <AdminPanel adminId={auth.user.id} />
        </main>
      </div>
    );
  }

  // Ruta del barbero: agenda propia y logout, sin tabs de reserva ni acciones
  // de administración (INC-13).
  if (auth.kind === "barber") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} userName={auth.user.name} onLogout={onLogout} />
        <main className="mx-auto max-w-3xl px-4 pb-12">
          <BarberAgenda />
        </main>
      </div>
    );
  }

  // Guarda de rol: solo una sesión CLIENT llega a las vistas de reserva.
  return (
    <div className="min-h-screen bg-brand-surface text-brand-ink">
      <TopBar shopName={shopName} userName={auth.user.name} onLogout={onLogout} />
      <main className="mx-auto max-w-lg space-y-5 px-4 pb-12">
        <nav
          aria-label="Navegación cliente"
          className="grid grid-cols-2 gap-1.5 rounded-xl bg-brand-white p-1.5 border border-brand-border"
        >
          <button
            type="button"
            aria-current={view === "reserve" ? "page" : undefined}
            className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold transition-colors ${
              view === "reserve"
                ? "border-brand-ink bg-brand-ink text-brand-white"
                : "border-transparent bg-transparent text-brand-ink hover:bg-brand-surface"
            }`}
            onClick={() => onViewChange("reserve")}
          >
            <Scissors className="h-4 w-4" aria-hidden="true" />
            <span>Reservar</span>
          </button>
          <button
            type="button"
            aria-current={view === "mine" ? "page" : undefined}
            className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold transition-colors ${
              view === "mine"
                ? "border-brand-ink bg-brand-ink text-brand-white"
                : "border-transparent bg-transparent text-brand-ink hover:bg-brand-surface"
            }`}
            onClick={() => onViewChange("mine")}
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            <span>Mis citas</span>
          </button>
        </nav>

        {view === "reserve" ? (
          <Booking
            clientName={auth.user.name}
            onBooked={onBooked}
            onGoToAppointments={() => onViewChange("mine")}
          />
        ) : (
          <MyAppointments refreshKey={refreshKey} />
        )}
      </main>
    </div>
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
