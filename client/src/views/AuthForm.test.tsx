import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuthForm, buildRegisterPayload } from "./AuthForm";

describe("AuthForm (Fase 2: P-04, P-05, T-01)", () => {
  it("normaliza espacios y omite teléfono vacío al registrar (P-05)", () => {
    expect(
      buildRegisterPayload({
        username: "  andres.perez  ",
        fullName: "  Andrés Pérez  ",
        phone: "   ",
        password: "password123",
      }),
    ).toEqual({
      username: "andres.perez",
      fullName: "Andrés Pérez",
      phone: undefined,
      password: "password123",
    });

    expect(
      buildRegisterPayload({
        username: "andres.perez",
        fullName: "Andrés Pérez",
        phone: " +593999999999 ",
        password: "password123",
      }).phone,
    ).toBe("+593999999999");
  });

  it("renderiza SSR sin overrides muertos en Card/Button ni estilos inline (P-04)", () => {
    const html = renderToString(<AuthForm onAuthenticated={() => {}} />);

    expect(html).toContain("Ingresar");
    expect(html).toContain("Registrarme");
    expect(html).toContain("rounded-3xl");
    expect(html).toContain("shadow-[var(--shadow-card)]");
    expect(html).toContain("font-extrabold");
    expect(html).toContain("shadow-[var(--shadow-cta)]");
    expect(html).toContain("placeholder:text-brand-ink/60");
    expect(html).not.toContain("placeholder:text-brand-ink/45");
    expect(html).not.toContain("shadow-xs");
    expect(html).not.toContain("font-semibold");
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/orange|amber/i);
  });
});
