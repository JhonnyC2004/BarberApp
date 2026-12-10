import { useEffect, useState } from "react";
import type { HealthResponse } from "../../shared/contracts";

type HealthState =
  { kind: "loading" } | { kind: "ok"; data: HealthResponse } | { kind: "error"; message: string };

export function App() {
  const [health, setHealth] = useState<HealthState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    fetch("/health", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json() as Promise<HealthResponse>;
      })
      .then((data) => setHealth({ kind: "ok", data }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message = error instanceof Error ? error.message : "Error desconocido";
        setHealth({ kind: "error", message });
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="app">
      <h1>Barberia</h1>
      <p>Proyecto en construccion (INC-01).</p>
      {health.kind === "loading" && <p>Consultando servidor...</p>}
      {health.kind === "ok" && <p>Servidor: {health.data.status}</p>}
      {health.kind === "error" && <p>Servidor no disponible: {health.message}</p>}
    </main>
  );
}
