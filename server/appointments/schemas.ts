import { z } from "zod";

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

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;
export type CloseAppointmentInput = z.infer<typeof closeAppointmentSchema>;
export type ReassignAppointmentInput = z.infer<typeof reassignAppointmentSchema>;
