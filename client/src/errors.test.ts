import { describe, expect, it } from "vitest";
import { ApiClientError } from "./api";
import { errorMessage } from "./errors";

describe("mensajes de error por codigo (M-01)", () => {
  it("distingue los 409 de reserva, cancelacion y estado", () => {
    expect(
      errorMessage(new ApiClientError(409, "SLOT_UNAVAILABLE", "x"), "fallo", "reserve"),
    ).toContain("horario");
    expect(
      errorMessage(new ApiClientError(409, "SLOT_UNAVAILABLE", "x"), "fallo", "cancel"),
    ).toContain("cancelar");
    expect(
      errorMessage(new ApiClientError(409, "CANCELLATION_WINDOW_CLOSED", "x"), "fallo", "cancel"),
    ).toContain("4 horas");
    expect(errorMessage(new ApiClientError(409, "INVALID_STATE", "x"), "fallo")).toContain(
      "cambió de estado",
    );
    expect(
      errorMessage(new ApiClientError(409, "CLOSE_TOO_EARLY", "x"), "fallo", "close"),
    ).toContain("lista para cerrar");
  });

  it("distingue el 409 de cierre de otros conflictos de la agenda", () => {
    expect(
      errorMessage(new ApiClientError(409, "SLOT_UNAVAILABLE", "x"), "fallo", "close"),
    ).toContain("cerrar");
    expect(
      errorMessage(new ApiClientError(409, "REASSIGN_NOT_ALLOWED", "x"), "fallo", "close"),
    ).toContain("reasignar");
    expect(errorMessage(new ApiClientError(409, "BARBER_INACTIVE", "x"), "fallo")).toContain(
      "barbero",
    );
    expect(errorMessage(new ApiClientError(403, "FORBIDDEN", "x"), "fallo")).toContain("permite");
  });

  it("usa el mensaje del servidor para codigos no mapeados y el fallback si no es API", () => {
    expect(errorMessage(new ApiClientError(500, "INTERNAL_ERROR", "Error interno"), "fallo")).toBe(
      "Error interno",
    );
    expect(errorMessage(new Error("otro"), "fallo")).toBe("fallo");
  });
});
