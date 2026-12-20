import { describe, expect, it } from "vitest";
import {
  barberInitials,
  buildBookingDays,
  buildWhatsAppBookingUrl,
  buildWhatsAppHelpUrl,
  firstNameOf,
  formatLongBusinessDate,
  getShopConfig,
  groupSlotsByPeriod,
} from "./booking";

describe("booking helpers (INC-19)", () => {
  it("calcula iniciales para avatar monograma y primer nombre", () => {
    expect(barberInitials("Mateo Silva")).toBe("MS");
    expect(barberInitials("Carlos")).toBe("CA");
    expect(barberInitials("   ")).toBe("BP");

    expect(firstNameOf("Andrés Pérez")).toBe("Andrés");
    expect(firstNameOf("   ")).toBe("Cliente");
  });

  it("agrupa slots en MAÑANA (< 12:00) y TARDE (>= 12:00) en America/Guayaquil", () => {
    // 14:00Z = 09:00 GYE (mañana), 16:45Z = 11:45 GYE (mañana),
    // 17:00Z = 12:00 GYE (tarde), 21:30Z = 16:30 GYE (tarde).
    const grouped = groupSlotsByPeriod([
      {
        startsAt: "2026-12-20T14:00:00.000Z",
        endsAt: "2026-12-20T14:30:00.000Z",
        blockedUntil: "2026-12-20T14:35:00.000Z",
      },
      {
        startsAt: "2026-12-20T16:45:00.000Z",
        endsAt: "2026-12-20T17:00:00.000Z",
        blockedUntil: "2026-12-20T17:05:00.000Z",
      },
      {
        startsAt: "2026-12-20T17:00:00.000Z",
        endsAt: "2026-12-20T17:30:00.000Z",
        blockedUntil: "2026-12-20T17:35:00.000Z",
      },
      {
        startsAt: "2026-12-20T21:30:00.000Z",
        endsAt: "2026-12-20T21:45:00.000Z",
        blockedUntil: "2026-12-20T21:50:00.000Z",
      },
    ]);

    expect(grouped.morning).toHaveLength(2);
    expect(grouped.afternoon).toHaveLength(2);
    expect(grouped.morning[0]?.startsAt).toBe("2026-12-20T14:00:00.000Z");
    expect(grouped.afternoon[0]?.startsAt).toBe("2026-12-20T17:00:00.000Z");
  });

  it("genera la franja de días respetando maxDate y formatea fecha larga en Guayaquil", () => {
    const days = buildBookingDays("2026-12-29", "2027-01-01", 7);
    expect(days.map((day) => day.date)).toEqual([
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
    expect(days[0]?.dayNumber).toBe("29");
    expect(days[3]?.dayNumber).toBe("1");

    const label = formatLongBusinessDate("2026-12-20T15:30:00.000Z");
    expect(label.toLowerCase()).toContain("20");
    expect(label.toLowerCase()).toContain("diciembre");
  });

  it("construye enlaces wa.me seguros desde VITE_* y descarta URLs no https", () => {
    const config = getShopConfig({
      VITE_SHOP_NAME: "Barbería Clásica",
      VITE_SHOP_ADDRESS: "Av. Principal 123",
      VITE_WHATSAPP_PHONE: "+593 99-888-7766",
      VITE_WHATSAPP_HELP_URL: "javascript:alert(1)",
    });

    expect(config.shopName).toBe("Barbería Clásica");
    expect(config.whatsappPhoneDigits).toBe("593998887766");
    expect(config.whatsappHelpUrl).toBeNull();

    const help = buildWhatsAppHelpUrl(config);
    expect(help).toMatch(/^https:\/\/wa\.me\/593998887766\?text=/);

    const summary = buildWhatsAppBookingUrl(config, {
      clientName: "Andrés",
      barberName: "Mateo",
      serviceName: "Corte",
      durationMin: 30,
      priceCents: 800,
      startsAt: "2026-12-20T15:30:00.000Z",
      shopName: config.shopName,
      shopAddress: config.shopAddress,
    });
    expect(summary).toMatch(/^https:\/\/wa\.me\/593998887766\?text=/);
    const decoded = decodeURIComponent(summary!.split("text=")[1] ?? "");
    expect(decoded).toContain("Andrés");
    expect(decoded).toContain("Mateo");
    expect(decoded).toContain("Corte (30 min)");
    expect(decoded).toContain("10:30");
    expect(decoded).toContain("Av. Principal 123");

    const emptyConfig = getShopConfig({});
    expect(buildWhatsAppHelpUrl(emptyConfig)).toBeNull();
    expect(
      buildWhatsAppBookingUrl(emptyConfig, {
        clientName: "Andrés",
        barberName: "Mateo",
        serviceName: "Corte",
        durationMin: 30,
        priceCents: 800,
        startsAt: "2026-12-20T15:30:00.000Z",
        shopName: "BarberApp",
      }),
    ).toBeNull();
  });
});
