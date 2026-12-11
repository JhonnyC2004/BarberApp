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

const reasonSchema = z.string().trim().max(200, "Maximo 200 caracteres").nullish();

export const createBarberBlockSchema = z
  .object({
    barberId: z.string({ error: "Requerido" }).trim().min(1, "Requerido").optional(),
    startsAt: instantSchema,
    endsAt: instantSchema,
    reason: reasonSchema,
  })
  .refine((value) => value.startsAt < value.endsAt, {
    message: "Debe ser posterior a startsAt",
    path: ["endsAt"],
  });

export const updateBarberBlockSchema = z
  .object({
    startsAt: instantSchema.optional(),
    endsAt: instantSchema.optional(),
    reason: reasonSchema,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Debe enviar al menos un campo",
  })
  .refine((value) => !value.startsAt || !value.endsAt || value.startsAt < value.endsAt, {
    message: "Debe ser posterior a startsAt",
    path: ["endsAt"],
  });

export type CreateBarberBlockInput = z.infer<typeof createBarberBlockSchema>;
export type UpdateBarberBlockInput = z.infer<typeof updateBarberBlockSchema>;
