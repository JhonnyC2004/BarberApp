import { Lock, Phone, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { AuthUser } from "../../../shared/contracts";
import { api } from "../api";
import { Alert, Button, Card } from "../components/ui";
import { errorMessage, type Notice } from "../errors";

interface AuthFormProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthForm({ onAuthenticated }: AuthFormProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);

    try {
      if (mode === "register") {
        await api.register({ username, fullName, phone: phone || undefined, password });
      } else {
        await api.login({ identifier: username, password });
      }
      // El registro 201 (y el login) ya dejan la cookie de sesion: se hace
      // bootstrap con GET /api/me en vez de re-autenticar.
      const session = await api.me();
      onAuthenticated(session.user);
    } catch (error) {
      setNotice({ kind: "error", text: errorMessage(error, "No se pudo autenticar", "auth") });
    } finally {
      setBusy(false);
    }
  }

  const inputClasses =
    "w-full rounded-lg border border-brand-border bg-brand-white py-2.5 pl-10 pr-3 text-sm text-brand-ink placeholder:text-brand-ink/45 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55";

  return (
    <Card padding="lg" className="w-full space-y-5">
      <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-brand-surface p-1">
        <button
          type="button"
          aria-pressed={mode === "login"}
          onClick={() => {
            setMode("login");
            setNotice(null);
          }}
          className={`rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
            mode === "login"
              ? "border-brand-ink bg-brand-ink text-brand-white"
              : "border-transparent bg-transparent text-brand-ink hover:bg-brand-white"
          }`}
        >
          Ingresar
        </button>
        <button
          type="button"
          aria-pressed={mode === "register"}
          onClick={() => {
            setMode("register");
            setNotice(null);
          }}
          className={`rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
            mode === "register"
              ? "border-brand-ink bg-brand-ink text-brand-white"
              : "border-transparent bg-transparent text-brand-ink hover:bg-brand-white"
          }`}
        >
          Registrarme
        </button>
      </div>

      <form onSubmit={(event) => void submit(event)} className="grid gap-4">
        <div className="grid gap-1.5">
          <label htmlFor="auth-username" className="text-sm font-medium text-brand-ink">
            {mode === "login" ? "Usuario o teléfono" : "Usuario"}
          </label>
          <div className="relative flex items-center">
            <User
              className="pointer-events-none absolute left-3 h-4 w-4 text-brand-ink/50"
              aria-hidden="true"
            />
            <input
              id="auth-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={mode === "login" ? "Ej. cliente1 o +593..." : "Ej. andres.perez"}
              autoComplete="username"
              disabled={busy}
              required
              className={inputClasses}
            />
          </div>
        </div>

        {mode === "register" && (
          <>
            <div className="grid gap-1.5">
              <label htmlFor="auth-fullname" className="text-sm font-medium text-brand-ink">
                Nombre completo
              </label>
              <div className="relative flex items-center">
                <User
                  className="pointer-events-none absolute left-3 h-4 w-4 text-brand-ink/50"
                  aria-hidden="true"
                />
                <input
                  id="auth-fullname"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Ej. Andrés Pérez"
                  autoComplete="name"
                  disabled={busy}
                  required
                  className={inputClasses}
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="auth-phone" className="text-sm font-medium text-brand-ink">
                Teléfono <span className="font-normal text-brand-ink/60">(opcional)</span>
              </label>
              <div className="relative flex items-center">
                <Phone
                  className="pointer-events-none absolute left-3 h-4 w-4 text-brand-ink/50"
                  aria-hidden="true"
                />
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
              </div>
              <p className="m-0 text-xs text-brand-ink/65">
                Formato internacional para ingresar también con tu celular.
              </p>
            </div>
          </>
        )}

        <div className="grid gap-1.5">
          <label htmlFor="auth-password" className="text-sm font-medium text-brand-ink">
            Contraseña
          </label>
          <div className="relative flex items-center">
            <Lock
              className="pointer-events-none absolute left-3 h-4 w-4 text-brand-ink/50"
              aria-hidden="true"
            />
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              disabled={busy}
              required
              className={inputClasses}
            />
          </div>
        </div>

        <Button type="submit" variant="primary" size="lg" fullWidth loading={busy}>
          {busy ? "Espere..." : mode === "register" ? "Crear cuenta" : "Ingresar"}
        </Button>
      </form>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}
    </Card>
  );
}
