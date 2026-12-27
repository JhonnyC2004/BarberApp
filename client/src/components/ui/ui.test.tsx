import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  areDemoBarberPhotosEnabled,
  clearFailedBarberPhotosCache,
  hashBarberId,
} from "./BarberAvatar";
import {
  Alert,
  Badge,
  BarberAvatar,
  Button,
  Card,
  ConfirmDialog,
  MoneyInput,
  resolveBarberPhoto,
  Skeleton,
  Spinner,
} from "./index";

describe("componentes base UI (smoke SSR, INC-18)", () => {
  it("renderiza Button en todas sus variantes y deshabilita en estado loading", () => {
    const primary = renderToString(<Button variant="primary">Agendar</Button>);
    expect(primary).toContain("Agendar");
    expect(primary).toContain("bg-brand-blue");
    expect(primary).toContain('type="button"');
    expect(primary).not.toContain("style=");

    const secondary = renderToString(<Button variant="secondary">Volver</Button>);
    expect(secondary).toContain("border-brand-control-border");
    expect(secondary).toContain("hover:border-brand-ink/60");

    const danger = renderToString(<Button variant="danger">Eliminar</Button>);
    expect(danger).toContain("bg-brand-red");

    const ghost = renderToString(<Button variant="ghost">Cerrar</Button>);
    expect(ghost).toContain("bg-transparent");

    const loading = renderToString(
      <Button variant="primary" loading>
        Guardando
      </Button>,
    );
    expect(loading).toContain("disabled");
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain("animate-spin");
    expect(loading).not.toContain('role="status"');
    expect(loading).not.toContain("Cargando...");
    expect(loading).not.toContain("style=");
  });

  it("renderiza Card en variantes default, dark y accent", () => {
    const def = renderToString(<Card variant="default">Base</Card>);
    expect(def).toContain("bg-brand-white");
    expect(def).not.toContain("style=");

    const dark = renderToString(<Card variant="dark">Hero</Card>);
    expect(dark).toContain("bg-brand-ink");
    expect(dark).not.toContain("style=");

    const accent = renderToString(<Card variant="accent">Resumen</Card>);
    expect(accent).toContain("border-l-brand-blue");
    expect(accent).not.toContain("style=");

    const elevated = renderToString(
      <Card radius="2xl" elevation="card">
        Panel
      </Card>,
    );
    expect(elevated).toContain("rounded-2xl");
    expect(elevated).not.toContain("rounded-xl");
    expect(elevated).toContain("shadow-[var(--shadow-card)]");
    expect(elevated).not.toContain("shadow-xs");
    expect(elevated).not.toContain("shadow-md");

    const rounded3xl = renderToString(
      <Card radius="3xl" elevation="card">
        Auth
      </Card>,
    );
    expect(rounded3xl).toContain("rounded-3xl");
    expect(rounded3xl).not.toContain("rounded-xl");
    expect(rounded3xl).toContain("shadow-[var(--shadow-card)]");
    expect(rounded3xl).not.toContain("shadow-xs");
  });

  it("renderiza Badge en variantes de la paleta clásica", () => {
    expect(renderToString(<Badge variant="neutral">Pendiente</Badge>)).toContain(
      "bg-brand-surface",
    );
    expect(renderToString(<Badge variant="blue">Confirmada</Badge>)).toContain(
      "text-brand-blue-dark",
    );
    expect(renderToString(<Badge variant="red">Cancelada</Badge>)).toContain("text-brand-red-dark");
    const dark = renderToString(<Badge variant="dark">Paso 1/4</Badge>);
    expect(dark).toContain("bg-brand-ink");
    expect(dark).not.toContain("style=");
  });

  it("renderiza Alert con roles ARIA correctos y lista de detalles", () => {
    const err = renderToString(
      <Alert
        variant="error"
        title="Conflicto"
        details={[{ field: "startsAt", message: "Horario ocupado" }]}
      >
        No se pudo reservar.
      </Alert>,
    );
    expect(err).toContain('role="alert"');
    expect(err).toContain("Conflicto");
    expect(err).toContain("startsAt");
    expect(err).toContain("Horario ocupado");
    expect(err).not.toContain("style=");

    const ok = renderToString(<Alert variant="success">Guardado</Alert>);
    expect(ok).toContain('role="status"');
    expect(ok).toContain("text-brand-blue-dark");

    const info = renderToString(<Alert variant="info">Aviso</Alert>);
    expect(info).toContain('role="status"');
  });

  it("renderiza Spinner con label accesible y sin style inline", () => {
    const srOnly = renderToString(<Spinner size="sm" />);
    expect(srOnly).toContain('role="status"');
    expect(srOnly).toContain("Cargando...");
    expect(srOnly).not.toContain("style=");

    const visible = renderToString(<Spinner size="lg" label="Actualizando agenda" />);
    expect(visible).toContain("Actualizando agenda");
  });

  it("renderiza ConfirmDialog solo cuando open es true usando <dialog> nativo", () => {
    const closed = renderToString(
      <ConfirmDialog
        open={false}
        title="Desactivar servicio"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(closed).toBe("");

    const opened = renderToString(
      <ConfirmDialog
        open
        title="Desactivar servicio"
        description="Ya no aparecerá para nuevas reservas."
        confirmLabel="Desactivar"
        tone="danger"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(opened).toContain("<dialog");
    expect(opened).toContain("dialog-surface");
    expect(opened).toContain("Desactivar servicio");
    expect(opened).toContain("Ya no aparecerá para nuevas reservas.");
    expect(opened).toContain("Desactivar");
    expect(opened).toContain("Cancelar");
    expect(opened).toContain("bg-brand-red");
    expect(opened).toContain("size-11");
    expect(opened).not.toContain("px-1.5");
    expect(opened).not.toContain("style=");
  });

  it("renderiza MoneyInput con prefijo $, sufijo USD, inputMode decimal y estado de error", () => {
    const valid = renderToString(
      <MoneyInput
        id="price"
        label="Precio"
        value="8.50"
        helperText="Ingresa el precio en dólares."
        onChange={() => {}}
      />,
    );
    expect(valid).toContain("Precio");
    expect(valid).toContain("$");
    expect(valid).toContain("USD");
    expect(valid).toContain('inputMode="decimal"');
    expect(valid).toContain('value="8.50"');
    expect(valid).toContain("Ingresa el precio en dólares.");
    expect(valid).not.toContain("style=");

    const invalid = renderToString(
      <MoneyInput
        id="price"
        label="Precio"
        value="8.501"
        error="Máximo 2 decimales"
        onChange={() => {}}
      />,
    );
    expect(invalid).toContain('aria-invalid="true"');
    expect(invalid).toContain("Máximo 2 decimales");
    expect(invalid).toContain('role="alert"');
  });

  it("renderiza Skeleton decorativo por defecto y sin estilos inline", () => {
    const html = renderToString(<Skeleton className="h-10 w-24" />);
    expect(html).toContain("skeleton-shimmer");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("style=");
  });

  it("aplica política DC-4 en BarberAvatar: bandera dev + hash estable por barberId, monograma en prod", () => {
    // Producción siempre devuelve false y monograma, aunque la bandera venga en true.
    expect(areDemoBarberPhotosEnabled({ DEV: false, VITE_ENABLE_DEMO_BARBER_PHOTOS: "true" })).toBe(
      false,
    );
    expect(
      resolveBarberPhoto("barber-1", { DEV: false, VITE_ENABLE_DEMO_BARBER_PHOTOS: "true" }),
    ).toBeNull();

    // Desarrollo sin bandera explícita también usa monograma.
    expect(areDemoBarberPhotosEnabled({ DEV: true })).toBe(false);
    expect(resolveBarberPhoto("barber-1", { DEV: true })).toBeNull();

    // Desarrollo con bandera explícita usa hash estable por barberId.
    const devEnv = { DEV: true, VITE_ENABLE_DEMO_BARBER_PHOTOS: "true" };
    expect(areDemoBarberPhotosEnabled(devEnv)).toBe(true);
    const first = resolveBarberPhoto("barber-abc-123", devEnv);
    const repeated = resolveBarberPhoto("barber-abc-123", devEnv);
    expect(first).toMatch(/^\/images\/barbers\/barbero-[123]\.jpg$/);
    expect(repeated).toBe(first);
    expect(hashBarberId("barber-abc-123")).toBe(hashBarberId("barber-abc-123"));
    expect(resolveBarberPhoto("   ", devEnv)).toBeNull();

    clearFailedBarberPhotosCache();

    // Por defecto (sin bandera) SSR renderiza monograma clásico incluso pasando barberId.
    const fallbackHtml = renderToString(<BarberAvatar barberId="barber-1" name="Carlos Gómez" />);
    expect(fallbackHtml).not.toContain("<img");
    expect(fallbackHtml).toContain("CG");
    expect(fallbackHtml).not.toContain("style=");
  });
});
