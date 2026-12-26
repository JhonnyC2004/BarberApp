import { describe, expect, it } from "vitest";
import { ApiClientError } from "./api";
import { errorMessage, noticeFromError } from "./errors";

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

  it("preserva error.details en el aviso de la UI (D6)", () => {
    const details = [
      { field: "appointments", message: "Cita c1 del barbero b1 (2027-01-05T14:00:00.000Z)" },
    ];
    const notice = noticeFromError(
      new ApiClientError(409, "APPOINTMENT_CONFLICT", "Conflicto", details),
      "fallo",
    );

    expect(notice.kind).toBe("error");
    expect(notice.text).toContain("citas confirmadas");
    expect(notice.details).toEqual(details);
  });

  it("no añade details vacíos al aviso", () => {
    expect(
      noticeFromError(new ApiClientError(400, "VALIDATION_ERROR", "x"), "fallo").details,
    ).toBeUndefined();
    expect(noticeFromError(new Error("otro"), "fallo").details).toBeUndefined();
  });

  it("mapea INVALID_CREDENTIALS y USER_EXISTS con tildes correctas (M-03)", () => {
    expect(errorMessage(new ApiClientError(401, "INVALID_CREDENTIALS", "x"), "fallo", "auth")).toBe(
      "Usuario, teléfono o contraseña incorrectos.",
    );
    expect(errorMessage(new ApiClientError(409, "USER_EXISTS", "x"), "fallo", "auth")).toBe(
      "Ese usuario o teléfono ya está registrado.",
    );
    expect(
      errorMessage(
        new ApiClientError(409, "CANCELLATION_WINDOW_CLOSED", "x"),
        "fallo",
        "cancel",
        6,
      ),
    ).toBe("Ya no es posible cancelar: faltan menos de 6 horas.");
    expect(
      errorMessage(new ApiClientError(409, "CANCEL_WINDOW_CLOSED", "x"), "fallo", "cancel", 1),
    ).toBe("Ya no es posible cancelar: faltan menos de 1 hora.");
  });
});
