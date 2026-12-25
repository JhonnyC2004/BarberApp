import { z } from "zod";
import { APPOINTMENT_STATUSES } from "../../shared/contracts.js";
import { isBusinessDate } from "../calendar/calendar.js";

const instantSchema = z
  .string({ error: "Requerido" })
  .trim()
  .pipe(
    z.iso.datetime({
      offset: true,
      error: "Debe ser fecha y hora ISO 8601 con offset (p. ej. 2027-01-01T10:00:00Z)",
    }),
  )
  .transform((value) => new Date(value));

export const createAppointmentSchema = z
  .object({
    barberId: z.string({ error: "Requerido" }).trim().min(1, "Requerido"),
    serviceId: z.string({ error: "Requerido" }).trim().min(1, "Requerido"),
    serviceIds: z
      .array(z.string().trim().min(1, "Requerido"))
      .min(1, "Minimo 1 servicio")
      .max(6, "Maximo 6 servicios")
      .optional(),
    startsAt: instantSchema,
  })
  .strict();

export const idempotencyKeySchema = z
  .string({ error: "Requerido" })
  .trim()
  .min(1, "Requerido")
  .max(128, "Maximo 128 caracteres");

export const cancelAppointmentSchema = z
  .object({
    reason: z.string().trim().max(200, "Maximo 200 caracteres").optional(),
  })
  .strict();

export const closeAppointmentSchema = z
  .object({
    status: z.enum(["COMPLETED", "NO_SHOW"]),
  })
  .strict();

/** La reversión no admite payload: cualquier campo es mass-assignment. */
export const reopenAppointmentSchema = z.object({}).strict();

export const reassignAppointmentSchema = z
  .object({
    barberId: z.string({ error: "Requerido" }).trim().min(1, "Requerido"),
  })
  .strict();

/** Parametro de ruta: no se exige UUID para que un id inexistente de 404 (INC-11). */
export const appointmentIdSchema = z
  .string({ error: "Requerido" })
  .trim()
  .min(1, "Requerido")
  .max(128, "Maximo 128 caracteres")
  // M-04: los ids reales son UUID; se admite ademas `-`/`_` para los tests de
  // contrato (`no-existe`) y se rechazan bytes NUL y demas caracteres raros.
  .regex(/^[A-Za-z0-9_-]+$/, "Id invalido");

export const appointmentQuerySchema = z
  .object({
    date: z.string().trim().refine(isBusinessDate, "Fecha invalida (YYYY-MM-DD)").optional(),
    status: z.enum(APPOINTMENT_STATUSES).optional(),
    pendingClose: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === "true")),
    limit: z.coerce.number().int().min(1, "Minimo 1").max(100, "Maximo 100").default(50),
    offset: z.coerce.number().int().min(0, "Minimo 0").default(0),
  })
  .strict()
  .refine((value) => !value.pendingClose || value.status === undefined, {
    message: "pendingClose no se puede combinar con status",
    path: ["pendingClose"],
  });

export const appointmentIdParamsSchema = z.object({ id: appointmentIdSchema }).strict();

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type AppointmentIdParams = z.infer<typeof appointmentIdParamsSchema>;
export type AppointmentQuery = z.infer<typeof appointmentQuerySchema>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;
export type CloseAppointmentInput = z.infer<typeof closeAppointmentSchema>;
export type ReassignAppointmentInput = z.infer<typeof reassignAppointmentSchema>;
