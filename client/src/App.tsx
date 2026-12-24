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
  shopAddress?: string | null;
  userName?: string;
  roleLabel?: string;
  onLogout?: () => void;
}

function TopBar({ shopName, shopAddress, userName, roleLabel, onLogout }: TopBarProps) {
  const subtitle = shopAddress ? `BARBERÍA · ${shopAddress}` : "BARBERÍA";

  return (
    <header className="mb-5 border-b border-brand-border bg-brand-white">
      {/* Franja superior exacta del frame Figma 3:73 (azul flexible + remate rojo 40px) */}
      <div aria-hidden="true" className="flex h-[3px] w-full">
        <span className="flex-1 bg-brand-blue" />
        <span className="w-[40px] shrink-0 bg-brand-red" />
      </div>
      <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-[10px] px-[22px]">
        <div className="flex min-w-0 flex-1 items-center gap-[10px]">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-[8px] bg-brand-ink text-[15px] font-bold leading-[19px] tracking-[-0.8px] text-brand-white"
          >
            {barberInitials(shopName)}
          </span>
          <div className="min-w-0 flex-1 space-y-px">
            <h1 className="m-0 truncate text-[17px] font-bold leading-[21px] tracking-[-0.4px] text-brand-ink">
              {shopName}
            </h1>
            <p className="m-0 truncate text-[8px] font-bold uppercase leading-[10px] tracking-[1.15px] text-brand-ink/60">
              {subtitle}
            </p>
          </div>
        </div>
        {userName && onLogout && (
          <>
            {/* Botón @menu 44×44 exacto del frame Figma 3:82 en móvil */}
            <details className="relative sm:hidden">
              <summary
                aria-label="Menú de sesión"
                className="tactile-press flex size-[44px] cursor-pointer list-none flex-col items-start justify-center gap-[4px] rounded-[9px] border border-brand-border bg-brand-white p-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue [&::-webkit-details-marker]:hidden"
              >
                <span aria-hidden="true" className="block h-[1.5px] w-[18px] bg-brand-ink" />
                <span aria-hidden="true" className="block h-[1.5px] w-[18px] bg-brand-ink" />
                <span aria-hidden="true" className="block h-[1.5px] w-[12px] bg-brand-ink" />
              </summary>
              <div className="absolute right-0 z-20 mt-2 w-56 space-y-2.5 rounded-xl border border-brand-border bg-brand-white p-3 shadow-lg">
                <div className="space-y-0.5">
                  <p className="m-0 truncate text-xs font-bold text-brand-ink">Hola, {userName}</p>
                  {roleLabel && (
                    <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-brand-blue-dark">
                      {roleLabel}
                    </p>
                  )}
                </div>
                <Button variant="secondary" size="sm" fullWidth onClick={onLogout}>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Cerrar sesión</span>
                </Button>
              </div>
            </details>

            {/* Cabecera completa en escritorio */}
            <div className="hidden items-center gap-2.5 sm:flex">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface px-3 py-1 text-xs font-semibold text-brand-ink">
                <span>Hola, {userName}</span>
                {roleLabel && (
                  <span className="rounded bg-brand-ink px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-white">
                    {roleLabel}
                  </span>
                )}
              </span>
              <Button variant="secondary" size="sm" onClick={onLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Cerrar sesión</span>
              </Button>
            </div>
          </>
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
  const { shopName, shopAddress } = getShopConfig();

  if (auth.kind === "loading") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} shopAddress={shopAddress} />
        <main className="mx-auto flex max-w-md justify-center px-4 py-12">
          <Spinner size="md" label="Cargando..." />
        </main>
      </div>
    );
  }

  if (auth.kind === "error") {
    return (
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} shopAddress={shopAddress} />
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
        <TopBar shopName={shopName} shopAddress={shopAddress} />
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
        <TopBar
          shopName={shopName}
          shopAddress={shopAddress}
          userName={auth.user.name}
          onLogout={onLogout}
        />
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
        <TopBar
          shopName={shopName}
          shopAddress={shopAddress}
          userName={auth.user.name}
          roleLabel="Admin"
          onLogout={onLogout}
        />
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
        <TopBar
          shopName={shopName}
          shopAddress={shopAddress}
          userName={auth.user.name}
          roleLabel="Barbero"
          onLogout={onLogout}
        />
        <main className="mx-auto max-w-3xl px-4 pb-12">
          <BarberAgenda />
        </main>
      </div>
    );
  }

  // Guarda de rol: solo una sesión CLIENT llega a las vistas de reserva.
  return (
    <div className="min-h-screen bg-brand-surface text-brand-ink">
      <TopBar
        shopName={shopName}
        shopAddress={shopAddress}
        userName={auth.user.name}
        roleLabel="Cliente"
        onLogout={onLogout}
      />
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
