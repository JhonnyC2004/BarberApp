import { CalendarDays, LogOut, MapPin, Menu, Scissors } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuthUser, PublicConfigResponse } from "../../shared/contracts";
import { api, ApiClientError, onUnauthorized } from "./api";
import {
  barberInitials,
  DEFAULT_PUBLIC_CONFIG,
  formatCancellationWindow,
  getShopConfig,
} from "./booking";
import { AnimatedContent } from "./components/AnimatedContent";
import { SpotlightCard } from "./components/SpotlightCard";
import { ActionLink000, Alert, Button, Spinner } from "./components/ui";
import { Separator } from "./components/ui/shadcn/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./components/ui/shadcn/sheet";
import { TooltipProvider } from "./components/ui/shadcn/tooltip";
import { errorMessage } from "./errors";
import { useSmoothScroll } from "./motion";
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
  wide?: boolean;
}

const NAV_LINK_BASE =
  "tactile-press cursor-pointer rounded-lg border border-transparent px-3.5 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue";
const NAV_LINK_ACTIVE = "bg-brand-white text-brand-blue shadow-[var(--shadow-card)]";
const NAV_LINK_IDLE = "bg-transparent text-brand-ink/65 hover:text-brand-ink";

function AmbientBackdrop() {
  return (
    <div aria-hidden="true" className="barber-bg-layer">
      <div className="barber-bg-grid" />
      <div className="barber-bg-glow-blue" />
      <div className="barber-bg-glow-red" />
    </div>
  );
}

function AnonymousLanding({
  shopName,
  shopAddress,
  publicConfig,
  onAuthenticated,
}: {
  shopName: string;
  shopAddress: string | null;
  publicConfig: PublicConfigResponse;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const cancellationLabel = formatCancellationWindow(publicConfig.cancellationWindowHours);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.25rem)] w-full max-w-5xl items-center px-4 py-8 sm:py-12">
      <div className="grid w-full items-stretch gap-8 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,430px)] lg:gap-10">
        {/* Columna editorial de escritorio: SpotlightCard de React Bits (luz sutil de estudio, CSP-safe) */}
        <AnimatedContent trigger="mount" distance={8} duration={0.24} className="hidden lg:flex">
          <SpotlightCard
            theme="dark"
            intensity={0.09}
            borderGlow={0.35}
            spotlightSize={320}
            className="flex w-full flex-col justify-between"
            aria-label={`Información de ${shopName}`}
          >
            <div aria-hidden="true" className="barber-stripe absolute inset-y-0 left-0 w-2" />

            <div className="flex flex-1 flex-col justify-between p-10 pl-12">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-10 place-items-center rounded-xl border border-brand-white/15 bg-brand-white/10 text-sm font-black italic tracking-tight text-brand-white"
                  >
                    {barberInitials(shopName)}
                  </span>
                  <span className="text-xs font-bold uppercase tracking-[0.18em] text-brand-white/75">
                    {shopName}
                  </span>
                </div>
                <span className="text-xs font-bold tabular-nums uppercase tracking-[0.14em] text-brand-white/55">
                  {`Agenda · ${publicConfig.bookingHorizonDays} días`}
                </span>
              </div>

              <div className="my-10 space-y-5">
                <h2 className="titular m-0 text-5xl leading-[0.94] tracking-tight text-brand-white xl:text-[3.5rem]">
                  Tu silla,
                  <br />
                  <span className="text-brand-white/65">a tu hora.</span>
                </h2>
                <p className="m-0 max-w-md text-sm leading-relaxed text-brand-white/75">
                  Elige tu barbero, combina los servicios de tu visita y lleva tu pase confirmado
                  sin esperas ni llamadas.
                </p>
              </div>

              <div className="space-y-4">
                <Separator className="bg-brand-white/15" />
                <ol className="m-0 grid list-none gap-3 p-0 text-sm">
                  <li className="grid grid-cols-[2rem_minmax(0,1fr)] items-baseline gap-2">
                    <span className="font-mono text-xs font-bold tabular-nums text-brand-white/50">
                      01
                    </span>
                    <span className="text-brand-white/90">
                      Reserva uno o varios servicios en una sola visita.
                    </span>
                  </li>
                  <li className="grid grid-cols-[2rem_minmax(0,1fr)] items-baseline gap-2">
                    <span className="font-mono text-xs font-bold tabular-nums text-brand-white/50">
                      02
                    </span>
                    <span className="text-brand-white/90">
                      Pago directo en el local, sin cobros por adelantado.
                    </span>
                  </li>
                  <li className="grid grid-cols-[2rem_minmax(0,1fr)] items-baseline gap-2">
                    <span className="font-mono text-xs font-bold tabular-nums text-brand-white/50">
                      03
                    </span>
                    <span className="text-brand-white/90">
                      {`Cancelación sin costo hasta ${cancellationLabel} antes desde Mis citas.`}
                    </span>
                  </li>
                </ol>

                {shopAddress && (
                  <p className="m-0 flex items-center gap-2 pt-2 text-xs text-brand-white/65">
                    <MapPin className="size-3.5 shrink-0 text-brand-red" aria-hidden="true" />
                    <span>{shopAddress}</span>
                  </p>
                )}
              </div>
            </div>
          </SpotlightCard>
        </AnimatedContent>

        {/* Columna de acceso: protagonista directo en móvil (above the fold) y anclado en escritorio */}
        <AnimatedContent
          trigger="mount"
          distance={10}
          duration={0.28}
          delay={0.04}
          className="mx-auto flex w-full max-w-md flex-col justify-center gap-5 lg:mx-0 lg:max-w-none"
        >
          <div className="space-y-1.5 lg:hidden">
            <h2 className="titular m-0 text-3xl text-brand-ink sm:text-4xl">
              Tu silla, a tu hora.
            </h2>
            <p className="m-0 text-sm text-brand-ink/70">
              Inicia sesión o crea tu cuenta para agendar tu cita.
            </p>
          </div>

          <AuthForm onAuthenticated={onAuthenticated} />

          <p className="m-0 text-center text-xs text-brand-ink/60 lg:hidden">
            {`Pago en el local · Cancelación hasta ${cancellationLabel} antes.`}
          </p>
        </AnimatedContent>
      </div>
    </main>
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
  wide = false,
}: TopBarProps) {
  const showClientNav = activeView !== undefined && onViewChange !== undefined;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header
      className={`sticky top-0 z-40 border-b border-brand-border bg-brand-white/90 backdrop-blur-md ${
        compactBottom ? "" : "mb-5"
      }`}
    >
      <div aria-hidden="true" className="barber-stripe h-1.5 w-full" />
      <div
        className={`flex h-14 w-full items-center justify-between gap-3 px-4 ${
          wide ? "lg:px-6" : "mx-auto max-w-5xl"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-ink text-sm font-black italic tracking-tight text-brand-white shadow-[var(--shadow-card)] ring-1 ring-brand-ink/15"
          >
            {barberInitials(shopName)}
          </span>
          <Separator orientation="vertical" className="h-5" />
          <h1 className="m-0 truncate text-[15px] font-extrabold tracking-tight text-brand-ink">
            {shopName}
          </h1>
        </div>

        {showClientNav && (
          <nav
            className="hidden items-center gap-1 rounded-xl border border-brand-border bg-brand-surface p-1 md:flex"
            aria-label="Navegación cliente"
          >
            <ActionLink000
              aria-current={activeView === "reserve" ? "page" : undefined}
              onClick={() => onViewChange("reserve")}
              className={`${NAV_LINK_BASE} ${
                activeView === "reserve" ? NAV_LINK_ACTIVE : NAV_LINK_IDLE
              }`}
            >
              <span>Reservar</span>
            </ActionLink000>
            <ActionLink000
              aria-current={activeView === "mine" ? "page" : undefined}
              onClick={() => onViewChange("mine")}
              className={`${NAV_LINK_BASE} ${
                activeView === "mine" ? NAV_LINK_ACTIVE : NAV_LINK_IDLE
              }`}
            >
              <span>Mis citas</span>
            </ActionLink000>
          </nav>
        )}

        {userName && onLogout && (
          <>
            {/* Menú lateral móvil (shadcn/ui Sheet) con foco gestionado y cierre accesible */}
            <div className="md:hidden">
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    aria-label="Abrir menú"
                    className="tactile-press grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-brand-ink hover:bg-brand-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
                  >
                    <Menu className="size-5" aria-hidden="true" />
                  </button>
                </SheetTrigger>
                <SheetContent side="right" className="w-[82vw] max-w-xs gap-0 p-0">
                  <div aria-hidden="true" className="barber-stripe h-1.5 w-full" />
                  <SheetHeader className="gap-1 px-5 pb-4 pt-5 text-left">
                    <SheetTitle className="titular text-xl text-brand-ink">
                      Hola, {userName}
                    </SheetTitle>
                    <SheetDescription className="text-xs font-semibold uppercase tracking-wider text-brand-blue-dark">
                      {roleLabel ?? shopName}
                    </SheetDescription>
                  </SheetHeader>
                  <Separator />

                  {showClientNav && (
                    <nav className="flex flex-col gap-1 p-3" aria-label="Navegación móvil">
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          onViewChange("reserve");
                        }}
                        aria-current={activeView === "reserve" ? "page" : undefined}
                        className={`tactile-press flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl border-0 px-3.5 text-left text-[15px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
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
                          setMobileMenuOpen(false);
                          onViewChange("mine");
                        }}
                        aria-current={activeView === "mine" ? "page" : undefined}
                        className={`tactile-press flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl border-0 px-3.5 text-left text-[15px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                          activeView === "mine"
                            ? "bg-brand-blue/10 text-brand-blue"
                            : "bg-transparent text-brand-ink hover:bg-brand-surface"
                        }`}
                      >
                        <CalendarDays className="size-4 text-brand-blue" aria-hidden="true" />
                        <span>Mis citas</span>
                      </button>
                    </nav>
                  )}

                  <SheetFooter className="border-t border-brand-border p-4">
                    <Button
                      variant="secondary"
                      size="md"
                      fullWidth
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onLogout();
                      }}
                      className="min-h-11"
                    >
                      <LogOut className="size-4" aria-hidden="true" />
                      <span>Cerrar sesión</span>
                    </Button>
                  </SheetFooter>
                </SheetContent>
              </Sheet>
            </div>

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
  const { shopName, shopAddress } = getShopConfig();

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
      <div className="min-h-screen bg-brand-surface text-brand-ink">
        <TopBar shopName={shopName} compactBottom />
        <AnonymousLanding
          shopName={shopName}
          shopAddress={shopAddress}
          publicConfig={publicConfig}
          onAuthenticated={onAuthenticated}
        />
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
            wide
            compactBottom
          />
          <main className="w-full px-4 pb-12 pt-4 lg:p-0">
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
    <TooltipProvider delayDuration={250}>
      <div className="min-h-screen bg-brand-surface text-brand-ink">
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
    </TooltipProvider>
  );
}

export function App() {
  useSmoothScroll();
  const [auth, setAuth] = useState<AuthState>({ kind: "loading" });
  const [view, setView] = useState<View>("reserve");
  const [refreshKey, setRefreshKey] = useState(0);
  const [publicConfig, setPublicConfig] = useState<PublicConfigResponse>(DEFAULT_PUBLIC_CONFIG);
  const bootstrapRequestRef = useRef(0);

  // M-03: sincroniza el <title> de la pestaña con VITE_SHOP_NAME.
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.title = getShopConfig().shopName;
    }
  }, []);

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
