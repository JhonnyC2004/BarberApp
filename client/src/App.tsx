import { CalendarDays, LogOut, Menu, Scissors } from "lucide-react";
import { GiComb, GiMustache, GiRazor, GiScissors } from "react-icons/gi";
import { TbRazorElectric } from "react-icons/tb";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthUser, PublicConfigResponse } from "../../shared/contracts";
import { api, ApiClientError, onUnauthorized } from "./api";
import { barberInitials, DEFAULT_PUBLIC_CONFIG, getShopConfig } from "./booking";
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
  roleLabel?: string;
  activeView?: View;
  onViewChange?: (view: View) => void;
  onLogout?: () => void;
  compactBottom?: boolean;
}

const NAV_LINK_BASE =
  "tactile-press cursor-pointer rounded-lg border border-transparent px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";
const NAV_LINK_ACTIVE = "bg-brand-blue/10 text-brand-blue";
const NAV_LINK_IDLE =
  "bg-transparent text-brand-ink/65 hover:bg-brand-surface hover:text-brand-ink";

function AmbientBackdrop({ subtle = false }: { subtle?: boolean }) {
  return (
    <div aria-hidden="true" className="barber-bg-layer">
      <div className="barber-bg-grid" />
      <div className="barber-bg-glow-blue" />
      <div className="barber-bg-glow-red" />
      <GiScissors className="barber-fall-item barber-fall-2 size-6 text-brand-blue" />
      <GiRazor className="barber-fall-item barber-fall-5 size-6 text-brand-ink" />
      <GiScissors className="barber-fall-item barber-fall-7 size-6 text-brand-ink" />
      {!subtle && (
        <>
          <TbRazorElectric className="barber-fall-item barber-fall-1 size-7 text-brand-ink" />
          <GiComb className="barber-fall-item barber-fall-3 size-7 text-brand-red" />
          <TbRazorElectric className="barber-fall-item barber-fall-4 size-6 text-brand-blue" />
          <GiMustache className="barber-fall-item barber-fall-6 size-7 text-brand-red" />
          <GiComb className="barber-fall-item barber-fall-8 size-6 text-brand-blue" />
        </>
      )}
    </div>
  );
}

/**
 * TopBar inspirada en el diseño de referencia Lovable (`sticky top-0`,
 * `.barber-stripe` animada, monograma inclinado + divisor vertical + navegación
 * integrada solo para `CLIENT`). RBAC estricto: `BARBER` y `ADMIN` nunca
 * reciben enlaces de reserva.
 */
function TopBar({
  shopName,
  userName,
  roleLabel,
  activeView,
  onViewChange,
  onLogout,
  compactBottom = false,
}: TopBarProps) {
  const showClientNav = activeView !== undefined && onViewChange !== undefined;
  const mobileMenuRef = useRef<HTMLDetailsElement | null>(null);

  function closeMobileMenu() {
    if (mobileMenuRef.current) {
      mobileMenuRef.current.open = false;
    }
  }

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    function handlePointerDown(event: Event) {
      const el = mobileMenuRef.current;
      if (!el || !el.open) {
        return;
      }
      const target = event.target;
      if (target instanceof Node && !el.contains(target)) {
        el.open = false;
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      const el = mobileMenuRef.current;
      if (!el || !el.open || event.key !== "Escape") {
        return;
      }
      el.open = false;
      el.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 border-b border-brand-border bg-brand-white/90 backdrop-blur-md ${
        compactBottom ? "" : "mb-5"
      }`}
    >
      <div aria-hidden="true" className="barber-stripe h-1.5 w-full" />
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-ink text-sm font-black italic tracking-tight text-brand-white"
          >
            {barberInitials(shopName)}
          </span>
          <span aria-hidden="true" className="h-5 w-px shrink-0 bg-brand-border" />
          <h1 className="m-0 truncate text-[15px] font-bold tracking-tight text-brand-ink">
            {shopName}
          </h1>
        </div>

        {showClientNav && (
          <nav className="hidden items-center gap-1 md:flex" aria-label="Navegación cliente">
            <button
              type="button"
              aria-current={activeView === "reserve" ? "page" : undefined}
              onClick={() => onViewChange("reserve")}
              className={`${NAV_LINK_BASE} ${
                activeView === "reserve" ? NAV_LINK_ACTIVE : NAV_LINK_IDLE
              }`}
            >
              <span>Reservar</span>
            </button>
            <button
              type="button"
              aria-current={activeView === "mine" ? "page" : undefined}
              onClick={() => onViewChange("mine")}
              className={`${NAV_LINK_BASE} ${
                activeView === "mine" ? NAV_LINK_ACTIVE : NAV_LINK_IDLE
              }`}
            >
              <span>Mis citas</span>
            </button>
          </nav>
        )}

        {userName && onLogout && (
          <>
            {/* Menú móvil compacto (360 px) nativo con <details> */}
            <details ref={mobileMenuRef} className="relative md:hidden">
              <summary
                aria-label="Abrir menú"
                className="tactile-press grid size-11 shrink-0 cursor-pointer list-none place-items-center rounded-lg text-brand-ink hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue [&::-webkit-details-marker]:hidden"
              >
                <Menu className="size-5" aria-hidden="true" />
              </summary>
              <div className="absolute right-0 z-50 mt-2 w-56 space-y-1 rounded-xl border border-brand-border bg-brand-white p-1.5 shadow-lg">
                <div className="border-b border-brand-border px-3 py-2">
                  <p className="m-0 truncate text-xs font-bold text-brand-ink">Hola, {userName}</p>
                  {roleLabel && (
                    <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-brand-blue-dark">
                      {roleLabel}
                    </p>
                  )}
                </div>

                {showClientNav && (
                  <div className="space-y-0.5 border-b border-brand-border pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        closeMobileMenu();
                        onViewChange("reserve");
                      }}
                      aria-current={activeView === "reserve" ? "page" : undefined}
                      className={`flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-3 text-left text-[15px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                        activeView === "reserve"
                          ? "bg-brand-blue/10 text-brand-blue"
                          : "bg-transparent text-brand-ink hover:bg-brand-surface"
                      }`}
                    >
                      <Scissors className="size-4 text-brand-blue" aria-hidden="true" />
                      <span>Reservar cita</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeMobileMenu();
                        onViewChange("mine");
                      }}
                      aria-current={activeView === "mine" ? "page" : undefined}
                      className={`flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-3 text-left text-[15px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                        activeView === "mine"
                          ? "bg-brand-blue/10 text-brand-blue"
                          : "bg-transparent text-brand-ink hover:bg-brand-surface"
                      }`}
                    >
                      <CalendarDays className="size-4 text-brand-blue" aria-hidden="true" />
                      <span>Mis citas</span>
                    </button>
                  </div>
                )}

                <div className="pt-1">
                  <Button
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() => {
                      closeMobileMenu();
                      onLogout();
                    }}
                    className="min-h-11"
                  >
                    <LogOut className="size-4" aria-hidden="true" />
                    <span>Cerrar sesión</span>
                  </Button>
                </div>
              </div>
            </details>

            {/* Sesión y logout en escritorio */}
            <div className="hidden items-center gap-2.5 md:flex">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface px-3 py-1 text-xs font-semibold text-brand-ink">
                <span>Hola, {userName}</span>
                {roleLabel && (
                  <span className="rounded bg-brand-ink px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-white">
                    {roleLabel}
                  </span>
                )}
              </span>
              <Button variant="secondary" size="sm" onClick={onLogout}>
                <LogOut className="size-4" aria-hidden="true" />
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
  publicConfig?: PublicConfigResponse;
  onViewChange: (view: View) => void;
  onLogout: () => void;
  onAuthenticated: (user: AuthUser) => void;
  onBooked: () => void;
  onRetry?: () => void;
}

/** Presentacional: permite verificar por SSR cada ruta de rol sin ejecutar efectos. */
export function AppContent({
  auth,
  view,
  refreshKey,
  publicConfig = DEFAULT_PUBLIC_CONFIG,
  onViewChange,
  onLogout,
  onAuthenticated,
  onBooked,
  onRetry,
}: AppContentProps) {
  const { shopName } = getShopConfig();

  if (auth.kind === "loading") {
    return (
      <div className="barber-bg min-h-screen text-brand-ink">
        <AmbientBackdrop />
        <div className="relative z-10">
          <TopBar shopName={shopName} />
          <main className="mx-auto flex max-w-md justify-center px-4 py-12">
            <Spinner size="md" label="Cargando..." />
          </main>
        </div>
      </div>
    );
  }

  if (auth.kind === "error") {
    return (
      <div className="barber-bg min-h-screen text-brand-ink">
        <AmbientBackdrop />
        <div className="relative z-10">
          <TopBar shopName={shopName} />
          <main className="mx-auto max-w-md space-y-3 px-4 pb-10">
            <Alert variant="error" title="Error de conexión">
              {auth.message}
            </Alert>
            {onRetry && (
              <div className="flex justify-center">
                <Button variant="secondary" size="md" onClick={onRetry} className="min-h-11">
                  Reintentar
                </Button>
              </div>
            )}
          </main>
        </div>
      </div>
    );
  }

  if (auth.kind === "anonymous") {
    return (
      <div className="barber-bg min-h-screen text-brand-ink">
        <AmbientBackdrop />
        <div className="relative z-10">
          <TopBar shopName={shopName} />
          <main className="motion-step mx-auto max-w-md space-y-4 px-4 pb-10">
            <div className="space-y-1">
              <h2 className="titular m-0 text-3xl text-brand-ink">Reserva tu cita</h2>
              <p className="m-0 text-sm text-brand-ink/70">
                Ingresa o crea tu cuenta en segundos para elegir barbero y horario.
              </p>
            </div>
            <AuthForm onAuthenticated={onAuthenticated} />
          </main>
        </div>
      </div>
    );
  }

  if (auth.kind === "other") {
    return (
      <div className="barber-bg min-h-screen text-brand-ink">
        <AmbientBackdrop />
        <div className="relative z-10">
          <TopBar shopName={shopName} userName={auth.user.name} onLogout={onLogout} />
          <main className="mx-auto max-w-md px-4 pb-10">
            <Alert variant="info">
              Esta sección es solo para clientes. Sesión activa: {auth.user.name}.
            </Alert>
          </main>
        </div>
      </div>
    );
  }

  // Ruta del admin: panel completo con logout, sin tabs de reserva ni agenda
  // del barbero (INC-14).
  if (auth.kind === "admin") {
    return (
      <div className="barber-bg min-h-screen text-brand-ink">
        <AmbientBackdrop />
        <div className="relative z-10">
          <TopBar
            shopName={shopName}
            userName={auth.user.name}
            roleLabel="Admin"
            onLogout={onLogout}
          />
          <main className="mx-auto max-w-5xl px-4 pb-12">
            <AdminPanel adminId={auth.user.id} />
          </main>
        </div>
      </div>
    );
  }

  // Ruta del barbero: agenda propia y logout, sin tabs de reserva ni acciones
  // de administración (INC-13).
  if (auth.kind === "barber") {
    return (
      <div className="barber-bg min-h-screen text-brand-ink">
        <AmbientBackdrop />
        <div className="relative z-10">
          <TopBar
            shopName={shopName}
            userName={auth.user.name}
            roleLabel="Barbero"
            onLogout={onLogout}
          />
          <main className="mx-auto max-w-3xl px-4 pb-12">
            <BarberAgenda barberId={auth.user.id} barberName={auth.user.name} />
          </main>
        </div>
      </div>
    );
  }

  // Guarda de rol: solo una sesión CLIENT llega a las vistas de reserva y Mis citas.
  return (
    <div className="barber-bg min-h-screen text-brand-ink">
      <AmbientBackdrop subtle={view === "reserve"} />
      <div className="relative z-10">
        <TopBar
          shopName={shopName}
          userName={auth.user.name}
          roleLabel="Cliente"
          activeView={view}
          onViewChange={onViewChange}
          onLogout={onLogout}
          compactBottom
        />
        {/* I-02: mantiene ambas vistas montadas para preservar borrador/confirmación al alternar */}
        <div hidden={view !== "reserve"}>
          <Booking
            clientName={auth.user.name}
            config={publicConfig}
            onBooked={onBooked}
            onGoToAppointments={() => onViewChange("mine")}
          />
        </div>
        <div hidden={view !== "mine"}>
          <MyAppointments
            refreshKey={refreshKey}
            clientName={auth.user.name}
            cancellationWindowHours={publicConfig.cancellationWindowHours}
            isActive={view === "mine"}
            onNewBooking={() => onViewChange("reserve")}
          />
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [auth, setAuth] = useState<AuthState>({ kind: "loading" });
  const [view, setView] = useState<View>("reserve");
  const [refreshKey, setRefreshKey] = useState(0);
  const [publicConfig, setPublicConfig] = useState<PublicConfigResponse>(DEFAULT_PUBLIC_CONFIG);
  const bootstrapRequestRef = useRef(0);

  useEffect(() => {
    let active = true;
    api
      .config()
      .then((response) => {
        if (active) {
          setPublicConfig(response);
        }
      })
      .catch(() => {
        // Conserva defaults seguros si /api/config falla transitoriamente.
      });
    return () => {
      active = false;
    };
  }, []);

  const bootstrapSession = useCallback(() => {
    const requestId = ++bootstrapRequestRef.current;
    setAuth({ kind: "loading" });
    api
      .me()
      .then((response) => {
        if (requestId === bootstrapRequestRef.current) {
          setAuth(stateForUser(response.user));
        }
      })
      .catch((error: unknown) => {
        if (requestId === bootstrapRequestRef.current) {
          setAuth(authStateFromBootstrapError(error));
        }
      });
  }, []);

  useEffect(() => {
    onUnauthorized(() => {
      bootstrapRequestRef.current += 1;
      setAuth({ kind: "anonymous" });
      setView("reserve");
    });

    bootstrapSession();

    return () => {
      bootstrapRequestRef.current += 1;
      onUnauthorized(null);
    };
  }, [bootstrapSession]);

  async function logout() {
    try {
      await api.logout();
    } finally {
      setAuth({ kind: "anonymous" });
      setView("reserve");
    }
  }

  return (
    <AppContent
      auth={auth}
      view={view}
      refreshKey={refreshKey}
      publicConfig={publicConfig}
      onViewChange={setView}
      onLogout={() => void logout()}
      onAuthenticated={(user) => setAuth(stateForUser(user))}
      onBooked={() => setRefreshKey((current) => current + 1)}
      onRetry={bootstrapSession}
    />
  );
}
