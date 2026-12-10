import { describe, expect, it } from "vitest";
import { ApiError, resolveError, toErrorBody } from "./errors.js";

describe("errores de API", () => {
  it("conserva el detalle de un ApiError", () => {
    const resolved = resolveError(
      new ApiError(400, "VALIDATION_ERROR", "Datos invalidos", [
        { field: "username", message: "Minimo 3 caracteres" },
      ]),
    );

    expect(resolved).toEqual({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Datos invalidos",
      details: [{ field: "username", message: "Minimo 3 caracteres" }],
    });
  });

  it("oculta los errores desconocidos sin filtrar internals", () => {
    const resolved = resolveError(new Error("database password hunter2 at 10.0.0.5"));

    expect(resolved).toEqual({
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Error interno",
    });
    expect(JSON.stringify(toErrorBody(resolved))).not.toContain("hunter2");
    expect(JSON.stringify(toErrorBody(resolved))).not.toContain("database");
  });

  it("mapea errores del parser de JSON y de carga", () => {
    expect(
      resolveError({
        type: "entity.parse.failed",
        status: 400,
      }),
    ).toEqual({ status: 400, code: "INVALID_JSON", message: "JSON invalido" });

    expect(
      resolveError({
        type: "entity.too.large",
        status: 413,
      }),
    ).toEqual({
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Carga demasiado grande",
    });
  });
});
