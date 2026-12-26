import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiClientError } from "../api";
import {
  formatTimeRange,
  groupSlotsByTimeBlocks,
  MAX_BOOKING_SERVICES,
  shiftBookingWeek,
} from "../booking";
import { Button } from "../components/ui";
import {
  availabilityErrorState,
  Booking,
  bookingCardClasses,
  generateIdempotencyKey,
  nextRadioIndex,
  resolveIdempotencyAttempt,
  resolveMissingResourceTransition,
  rovingTabIndex,
  shouldFetchAvailability,
  shouldKeepIdempotencyKey,
  toggleServiceSelection,
} from "./Booking";

describe("Booking hardening (Ronda 1)", () => {
  it("F1: limpia slots y selección cuando falla /api/availability", () => {
    const rateLimited = availabilityErrorState(
      new ApiClientError(429, "RATE_LIMITED", "Too many requests"),
    );
    expect(rateLimited.slots).toEqual([]);
    expect(rateLimited.selected).toBe("");
    expect(rateLimited.error).toContain("Demasiados intentos");

    const network = availabilityErrorState(new TypeError("Failed to fetch"));
    expect(network).toEqual({
      slots: [],
      selected: "",
      error: "No se pudo cargar la disponibilidad",
    });
  });

  it("F2: genera clases mutuamente excluyentes en tarjetas de barbero y servicio", () => {
    const active = bookingCardClasses(true);
    expect(active).toContain("border-brand-blue");
    expect(active).toContain("bg-brand-blue/[0.06]");
    expect(active).toContain("hover:border-brand-blue");
    expect(active).not.toContain("border-brand-border");
    expect(active).not.toContain("bg-brand-white");
    expect(active).not.toContain("hover:border-brand-ink/50");

    const idle = bookingCardClasses(false);
    expect(idle).toContain("border-brand-border");
    expect(idle).toContain("bg-brand-white");
    expect(idle).toContain("hover:border-brand-ink/50");
    expect(idle).not.toContain("border-brand-blue");
    expect(idle).not.toContain("bg-brand-blue/[0.06]");
    expect(idle).not.toContain("hover:border-brand-blue");

    const blocked = bookingCardClasses(false, true);
    expect(blocked).toContain("cursor-not-allowed");
    expect(blocked).toContain("bg-brand-surface");
    expect(blocked).not.toContain("opacity-60");
    expect(blocked).not.toContain("hover:border-brand-ink/50");
    expect(blocked).not.toContain("hover:border-brand-blue");
  });

  it("F3/F22: Button emite variantes limpias sin colisión de cascada Tailwind", () => {
    const ctaHtml = renderToString(
      <Button
        variant="primary"
        size="lg"
        shape="xl"
        align="between"
        weight="extrabold"
        elevation="cta"
        fullWidth
        className="cta-shine h-14 italic"
      >
        Continuar
      </Button>,
    );
    expect(ctaHtml).toContain("justify-between");
    expect(ctaHtml).toContain("font-extrabold");
    expect(ctaHtml).toContain("shadow-[var(--shadow-cta)]");
    expect(ctaHtml).toContain("rounded-xl");
    expect(ctaHtml).not.toContain("justify-center");
    expect(ctaHtml).not.toContain("font-semibold");
    expect(ctaHtml).not.toContain("shadow-xs");
    expect(ctaHtml).not.toContain("rounded-lg");
    expect(ctaHtml).not.toContain("style=");

    const iconHtml = renderToString(
      <Button variant="secondary" size="icon" aria-label="Semana anterior">
        ‹
      </Button>,
    );
    expect(iconHtml).toContain("size-11");
    expect(iconHtml).not.toContain("px-3");
    expect(iconHtml).not.toContain("py-1.5");
  });

  it("F4: genera UUID v4 también cuando crypto.randomUUID no existe", () => {
    expect(
      generateIdempotencyKey({
        randomUUID: () => "11111111-2222-4333-8444-555555555555",
      }),
    ).toBe("11111111-2222-4333-8444-555555555555");

    const fallback = generateIdempotencyKey({
      getRandomValues: (array) => {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        for (let index = 0; index < bytes.length; index += 1) {
          bytes[index] = index * 17;
        }
        return array;
      },
    });
    expect(fallback).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );

    expect(() => generateIdempotencyKey({})).toThrow("No se pudo generar la clave de idempotencia");
  });

  it("F5: reutiliza Idempotency-Key en reintentos de red/5xx y rota en 4xx o cambio de selección", () => {
    const first = resolveIdempotencyAttempt(null, "b1|s1|2026-12-20T15:00:00Z", {
      randomUUID: () => "11111111-1111-4111-8111-111111111111",
    });
    const retry = resolveIdempotencyAttempt(first, "b1|s1|2026-12-20T15:00:00Z", {
      randomUUID: () => "22222222-2222-4222-8222-222222222222",
    });
    const changed = resolveIdempotencyAttempt(first, "b1|s1,s2|2026-12-20T15:00:00Z", {
      randomUUID: () => "33333333-3333-4333-8333-333333333333",
    });

    expect(retry.key).toBe("11111111-1111-4111-8111-111111111111");
    expect(changed.key).toBe("33333333-3333-4333-8333-333333333333");

    expect(shouldKeepIdempotencyKey(new TypeError("Failed to fetch"))).toBe(true);
    expect(shouldKeepIdempotencyKey(new ApiClientError(503, "INTERNAL_ERROR", "Down"))).toBe(true);
    expect(shouldKeepIdempotencyKey(new ApiClientError(409, "SLOT_UNAVAILABLE", "Ocupado"))).toBe(
      false,
    );
    expect(shouldKeepIdempotencyKey(new ApiClientError(404, "NOT_FOUND", "Inactivo"))).toBe(false);
  });

  it("F6: solo consulta disponibilidad cuando el usuario está en el Paso 3", () => {
    expect(shouldFetchAvailability(1, "b1", ["s1"], "2026-12-20")).toBe(false);
    expect(shouldFetchAvailability(2, "b1", ["s1", "s2"], "2026-12-20")).toBe(false);
    expect(shouldFetchAvailability(4, "b1", ["s1"], "2026-12-20")).toBe(false);
    expect(shouldFetchAvailability("confirmed", "b1", ["s1"], "2026-12-20")).toBe(false);
    expect(shouldFetchAvailability(3, "", ["s1"], "2026-12-20")).toBe(false);
    expect(shouldFetchAvailability(3, "b1", [], "2026-12-20")).toBe(false);
    expect(shouldFetchAvailability(3, "b1", ["s1"], "")).toBe(false);
    expect(shouldFetchAvailability(3, "b1", ["s1"], "2026-12-20")).toBe(true);
  });

  it("F8: aplica tope máximo de 6 servicios informando hitLimit y permitiendo desmarcar", () => {
    const full = Array.from({ length: MAX_BOOKING_SERVICES }, (_, index) => `s${index + 1}`);
    const blocked = toggleServiceSelection(full, "s7");
    expect(blocked.hitLimit).toBe(true);
    expect(blocked.serviceIds).toEqual(full);

    const removed = toggleServiceSelection(full, "s3");
    expect(removed.hitLimit).toBe(false);
    expect(removed.serviceIds).toHaveLength(MAX_BOOKING_SERVICES - 1);
    expect(removed.serviceIds).not.toContain("s3");
  });

  it("F12: shiftBookingWeek mantiene siempre date dentro de la tira visible", () => {
    // Reproducción exacta de la crítica: tira 6-12 dic con date=12 dic -> retroceder deja 1-7 dic.
    expect(shiftBookingWeek("2026-12-06", "2026-12-12", -7, "2026-12-01", "2026-12-31")).toEqual({
      windowStart: "2026-12-01",
      date: "2026-12-01",
    });

    // Si date ya cae dentro de [minDate, minDate+6], se conserva.
    expect(shiftBookingWeek("2026-12-03", "2026-12-05", -7, "2026-12-01", "2026-12-31")).toEqual({
      windowStart: "2026-12-01",
      date: "2026-12-05",
    });

    // Avance semanal que deja date fuera por la izquierda -> mueve date al inicio de la nueva tira.
    expect(shiftBookingWeek("2026-12-20", "2026-12-22", 7, "2026-12-01", "2026-12-31")).toEqual({
      windowStart: "2026-12-27",
      date: "2026-12-27",
    });

    // Más allá de maxDate -> conserva la ventana y la fecha actual.
    expect(shiftBookingWeek("2026-12-27", "2026-12-30", 7, "2026-12-01", "2026-12-31")).toEqual({
      windowStart: "2026-12-27",
      date: "2026-12-30",
    });
  });

  it("F9: calcula navegación por flechas, Home/End y roving tabIndex para radiogroup", () => {
    expect(nextRadioIndex(0, "ArrowRight", 4)).toBe(1);
    expect(nextRadioIndex(3, "ArrowDown", 4)).toBe(0);
    expect(nextRadioIndex(0, "ArrowLeft", 4)).toBe(3);
    expect(nextRadioIndex(2, "ArrowUp", 4)).toBe(1);
    expect(nextRadioIndex(2, "Home", 4)).toBe(0);
    expect(nextRadioIndex(1, "End", 4)).toBe(3);
    expect(nextRadioIndex(0, "Tab", 4)).toBeNull();
    expect(nextRadioIndex(0, "ArrowRight", 0)).toBeNull();

    expect(rovingTabIndex(0, -1)).toBe(0);
    expect(rovingTabIndex(1, -1)).toBe(-1);
    expect(rovingTabIndex(2, 2)).toBe(0);
    expect(rovingTabIndex(0, 2)).toBe(-1);
  });

  it("P-08: resolveMissingResourceTransition redirige al paso correcto tras recargar catálogo", () => {
    const barbers = [{ id: "b1", name: "Barbero 1" }];
    const services = [
      { id: "s1", name: "Corte", durationMin: 30, priceCents: 800, active: true },
      { id: "s2", name: "Barba", durationMin: 15, priceCents: 500, active: true },
    ];

    // Barbero inactivo -> Paso 1 limpiando barberId
    expect(resolveMissingResourceTransition({ barbers, services }, "b-off", ["s1"])).toEqual({
      step: 1,
      barberId: "",
      serviceIds: ["s1"],
      retryAvailability: false,
    });

    // Servicio inactivo -> Paso 2 conservando solo los activos
    expect(resolveMissingResourceTransition({ barbers, services }, "b1", ["s1", "s-off"])).toEqual({
      step: 2,
      barberId: "b1",
      serviceIds: ["s1"],
      retryAvailability: false,
    });

    // Todo sigue activo -> Paso 3 refrescando disponibilidad (no Paso 1)
    expect(resolveMissingResourceTransition({ barbers, services }, "b1", ["s1", "s2"])).toEqual({
      step: 3,
      barberId: "b1",
      serviceIds: ["s1", "s2"],
      retryAvailability: true,
    });
  });

  it("F11/F16: agrupa slots en sub-bloques de 2 h y formatea rangos horarios en America/Guayaquil", () => {
    // 13:30Z=08:30, 14:45Z=09:45, 15:15Z=10:15, 17:00Z=12:00, 19:30Z=14:30, 21:00Z=16:00 (GYE UTC-5)
    const blocks = groupSlotsByTimeBlocks([
      {
        startsAt: "2026-12-20T13:30:00.000Z",
        endsAt: "2026-12-20T14:00:00.000Z",
        blockedUntil: "2026-12-20T14:05:00.000Z",
      },
      {
        startsAt: "2026-12-20T14:45:00.000Z",
        endsAt: "2026-12-20T15:15:00.000Z",
        blockedUntil: "2026-12-20T15:20:00.000Z",
      },
      {
        startsAt: "2026-12-20T15:15:00.000Z",
        endsAt: "2026-12-20T15:45:00.000Z",
        blockedUntil: "2026-12-20T15:50:00.000Z",
      },
      {
        startsAt: "2026-12-20T17:00:00.000Z",
        endsAt: "2026-12-20T17:30:00.000Z",
        blockedUntil: "2026-12-20T17:35:00.000Z",
      },
      {
        startsAt: "2026-12-20T19:30:00.000Z",
        endsAt: "2026-12-20T20:00:00.000Z",
        blockedUntil: "2026-12-20T20:05:00.000Z",
      },
      {
        startsAt: "2026-12-20T21:00:00.000Z",
        endsAt: "2026-12-20T21:30:00.000Z",
        blockedUntil: "2026-12-20T21:35:00.000Z",
      },
    ]);

    expect(blocks.morning.map((b) => b.label)).toEqual(["08:00 – 10:00", "10:00 – 12:00"]);
    expect(blocks.morning[0]?.items).toHaveLength(2);
    expect(blocks.morning[1]?.items).toHaveLength(1);
    expect(blocks.afternoon.map((b) => b.label)).toEqual([
      "12:00 – 14:00",
      "14:00 – 16:00",
      "16:00 – 18:00",
    ]);

    expect(formatTimeRange("2026-12-20T15:30:00.000Z", 45)).toBe("10:30 – 11:15");
  });

  it("renderiza SSR del wizard respetando CSP, contraste F15, safe-area F23 y CTA limpio", () => {
    const html = renderToString(<Booking clientName="Andrés Pérez" onBooked={() => {}} />);

    expect(html).toContain("Paso 1/4");
    expect(html).toContain("Continuar");
    expect(html).toContain("justify-between");
    expect(html).toContain("font-extrabold");
    expect(html).toContain("shadow-[var(--shadow-cta)]");
    expect(html).toContain("bg-brand-ink/45");
    expect(html).toContain("text-brand-ink/60");
    expect(html).toContain("safe-area-inset-bottom");
    expect(html).toContain("lg:hidden");
    expect(html).toContain("lg:pb-12");
    expect(html).not.toContain("justify-center");
    expect(html).not.toContain("font-semibold");
    expect(html).not.toContain("shadow-xs");
    expect(html).not.toContain("text-brand-border");
    expect(html).not.toContain("h-4 truncate");
    expect(html).not.toContain("Barbero 01");
    expect(html).not.toContain("Agenda disponible");
    expect(html).not.toContain(">wa.me<");
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/orange|amber/i);
  });
});
