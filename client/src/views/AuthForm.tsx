import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import type { AuthUser, RegisterRequest } from "../../../shared/contracts";
import { api } from "../api";
import { ActionLink000, Alert, Button, Card } from "../components/ui";
import { Separator } from "../components/ui/shadcn/separator";
import { noticeFromError, type Notice } from "../errors";
import { CSP_SAFE_CLEAR_PROPS, MOTION_DURATION, MOTION_EASE, useEditorialMotion } from "../motion";

interface AuthFormProps {
  onAuthenticated: (user: AuthUser) => void;
}

/** Normaliza el payload de registro evitando enviar teléfonos con solo espacios (P-05). */
export function buildRegisterPayload(input: {
  username: string;
  fullName: string;
  phone: string;
  password: string;
}): RegisterRequest {
  const trimmedPhone = input.phone.trim();
  return {
    username: input.username.trim(),
    fullName: input.fullName.trim(),
    phone: trimmedPhone ? trimmedPhone : undefined,
    password: input.password,
  };
}

export function AuthForm({ onAuthenticated }: AuthFormProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const formScopeRef = useRef<HTMLDivElement | null>(null);
  const hasInteractedModeRef = useRef(false);

  // Al alternar Ingresar ↔ Registrarme: entrada conjunta rápida (180ms, sin cola de stagger).
  useEditorialMotion(
    (gsap) => {
      if (!hasInteractedModeRef.current) {
        return;
      }
      const targets = mode === "register" ? "[data-auth-extra]" : "[data-auth-core]";
      gsap.from(targets, {
        y: 6,
        opacity: 0,
        duration: MOTION_DURATION.fast,
        ease: MOTION_EASE.editorial,
        overwrite: "auto",
        clearProps: CSP_SAFE_CLEAR_PROPS,
      });
    },
    { scope: formScopeRef, dependencies: [mode] },
  );

  function switchMode(next: "login" | "register") {
    if (next === mode) {
      return;
    }
    hasInteractedModeRef.current = true;
    setMode(next);
    setNotice(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);

    try {
      if (mode === "register") {
        await api.register(buildRegisterPayload({ username, fullName, phone, password }));
      } else {
        await api.login({ identifier: username.trim(), password });
      }
      // El registro 201 (y el login) ya dejan la cookie de sesion: se hace
      // bootstrap con GET /api/me en vez de re-autenticar.
      const session = await api.me();
      onAuthenticated(session.user);
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo autenticar", "auth"));
    } finally {
      setBusy(false);
    }
  }

  const inputClasses =
    "h-11 w-full rounded-xl border border-brand-control-border bg-brand-white px-3.5 text-sm text-brand-ink placeholder:text-brand-ink/60 transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out)] hover:border-brand-ink/45 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55";

  return (
    <Card
      padding="none"
      radius="3xl"
      elevation="card"
      className="w-full overflow-hidden border-brand-border"
    >
      <div ref={formScopeRef} className="flex flex-col gap-6 p-6 sm:p-8">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-xl font-extrabold tracking-tight text-brand-ink">
              {mode === "login" ? "Bienvenido de vuelta" : "Crea tu cuenta"}
            </h3>
            <p className="m-0 text-sm text-brand-ink/65">
              {mode === "login"
                ? "Ingresa con tu usuario o teléfono registrado."
                : "Regístrate para reservar y gestionar tus turnos."}
            </p>
          </div>

          {/* Selector editorial minimalista con indicador inferior de tinta */}
          <div className="grid grid-cols-2 border-b border-brand-border">
            <button
              type="button"
              aria-pressed={mode === "login"}
              onClick={() => switchMode("login")}
              className={`tactile-press relative min-h-11 cursor-pointer border-0 bg-transparent px-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                mode === "login"
                  ? "text-brand-ink after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-brand-ink after:content-['']"
                  : "text-brand-ink/55 hover:text-brand-ink"
              }`}
            >
              Ingresar
            </button>
            <button
              type="button"
              aria-pressed={mode === "register"}
              onClick={() => switchMode("register")}
              className={`tactile-press relative min-h-11 cursor-pointer border-0 bg-transparent px-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue ${
                mode === "register"
                  ? "text-brand-ink after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-brand-ink after:content-['']"
                  : "text-brand-ink/55 hover:text-brand-ink"
              }`}
            >
              Registrarme
            </button>
          </div>
        </div>

        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <div data-auth-core="" className="flex flex-col gap-1.5">
            <label htmlFor="auth-username" className="text-sm font-bold text-brand-ink">
              {mode === "login" ? "Usuario o teléfono" : "Usuario"}
            </label>
            <input
              id="auth-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={mode === "login" ? "Ej. cliente1 o +593..." : "Ej. andres.perez"}
              autoComplete="username"
              minLength={mode === "register" ? 3 : 1}
              maxLength={mode === "register" ? 30 : 120}
              disabled={busy}
              required
              className={inputClasses}
            />
            {mode === "register" && (
              <p className="m-0 text-xs text-brand-ink/60">
                3 a 30 caracteres: letras, números, punto o guion bajo.
              </p>
            )}
          </div>

          {mode === "register" && (
            <>
              <div data-auth-extra="" className="flex flex-col gap-1.5">
                <label htmlFor="auth-fullname" className="text-sm font-bold text-brand-ink">
                  Nombre completo
                </label>
                <input
                  id="auth-fullname"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Ej. Andrés Pérez"
                  autoComplete="name"
                  maxLength={120}
                  disabled={busy}
                  required
                  className={inputClasses}
                />
              </div>

              <div data-auth-extra="" className="flex flex-col gap-1.5">
                <label htmlFor="auth-phone" className="text-sm font-bold text-brand-ink">
                  Teléfono <span className="font-normal text-brand-ink/60">(opcional)</span>
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="+593999999999"
                  autoComplete="tel"
                  disabled={busy}
                  className={inputClasses}
                />
                <p className="m-0 text-xs text-brand-ink/60">
                  Útil si prefieres ingresar con tu celular.
                </p>
              </div>
            </>
          )}

          <div data-auth-core="" className="flex flex-col gap-1.5">
            <label htmlFor="auth-password" className="text-sm font-bold text-brand-ink">
              Contraseña
            </label>
            <div className="relative flex items-center">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                minLength={mode === "register" ? 8 : 1}
                maxLength={128}
                disabled={busy}
                required
                className={`${inputClasses} pr-11`}
              />
              <button
                type="button"
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                aria-pressed={showPassword}
                disabled={busy}
                onClick={() => setShowPassword((current) => !current)}
                className="tactile-press absolute right-0.5 grid size-10 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-brand-ink/60 transition-colors hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue disabled:cursor-not-allowed disabled:opacity-50"
              >
                {showPassword ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {mode === "register" && (
              <p className="m-0 text-xs text-brand-ink/60">Mínimo 8 caracteres.</p>
            )}
          </div>

          <div className="pt-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              shape="xl"
              align="between"
              weight="extrabold"
              elevation="cta"
              fullWidth
              loading={busy}
              className="h-12 italic"
            >
              <span>{busy ? "Espere..." : mode === "register" ? "Crear cuenta" : "Ingresar"}</span>
              {!busy && <ArrowRight className="size-4" aria-hidden="true" />}
            </Button>
          </div>
        </form>

        {notice && (
          <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
            {notice.text}
          </Alert>
        )}

        <div className="flex flex-col gap-3">
          <Separator />
          <p className="m-0 flex items-center justify-center gap-1.5 text-xs text-brand-ink/65">
            <span>{mode === "login" ? "¿Primera vez en la barbería?" : "¿Ya tienes cuenta?"}</span>
            <ActionLink000
              onClick={() => switchMode(mode === "login" ? "register" : "login")}
              className="text-xs font-bold text-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
            >
              {mode === "login" ? "Crear cuenta" : "Iniciar sesión"}
            </ActionLink000>
          </p>
        </div>
      </div>
    </Card>
  );
}
