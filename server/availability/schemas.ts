import { z } from "zod";
import { isBusinessDate } from "../calendar/calendar.js";

const identifierSchema = z
  .string({ error: "Requerido" })
  .trim()
  .min(1, "Requerido")
  .max(100, "Maximo 100 caracteres")
  .regex(/^[A-Za-z0-9_-]+$/, "Identificador invalido");

export const availabilityQuerySchema = z.object({
  barberId: identifierSchema,
  serviceId: identifierSchema,
  date: z
    .string({ error: "Requerido" })
    .trim()
    .refine(isBusinessDate, "Fecha invalida (YYYY-MM-DD)"),
});

export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;
