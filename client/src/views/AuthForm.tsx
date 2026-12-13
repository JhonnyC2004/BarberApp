import { useState, type FormEvent } from "react";
import type { AuthUser } from "../../../shared/contracts";
import { api } from "../api";
import { errorMessage, type Notice } from "../errors";
import { NoticeLine } from "../components/Notice";

interface AuthFormProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthForm({ onAuthenticated }: AuthFormProps) {
  const [mode, setMode] = useState<"register" | "login">("register");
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

  return (
    <section className="card">
      <div className="tabs">
        <button
          type="button"
          className={mode === "register" ? "active" : ""}
          onClick={() => setMode("register")}
        >
          Registrarme
        </button>
        <button
          type="button"
          className={mode === "login" ? "active" : ""}
          onClick={() => setMode("login")}
        >
          Ingresar
        </button>
      </div>

      <form onSubmit={(event) => void submit(event)} className="form">
        <label>
          Usuario
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            required
          />
        </label>
        {mode === "register" && (
          <>
            <label>
              Nombre
              <input
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                required
              />
            </label>
            <label>
              Teléfono (opcional)
              <input value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
          </>
        )}
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Espere..." : mode === "register" ? "Crear cuenta" : "Ingresar"}
        </button>
      </form>
      <NoticeLine notice={notice} />
    </section>
  );
}
