import { z } from "zod";
import { isBusinessDate } from "../calendar/calendar.js";

const identifierSchema = z
  .string({ error: "Requerido" })
  .trim()
  .min(1, "Requerido")
  .max(100, "Maximo 100 caracteres")
  .regex(/^[A-Za-z0-9_-]+$/, "Identificador invalido");

export const availabilityQuerySchema = z
  .object({
    barberId: identifierSchema,
    serviceId: identifierSchema,
    /** Lista opcional separada por comas (`id1,id2`) cuando se eligen varios servicios. */
    serviceIds: z
      .string()
      .trim()
      .max(600, "Demasiados servicios")
      .optional()
      .transform((value) => {
        if (!value) {
          return undefined;
        }
        return [
          ...new Set(
            value
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean),
          ),
        ];
      })
      .refine(
        (list) =>
          list === undefined ||
          (list.length >= 1 &&
            list.length <= 6 &&
            list.every((id) => id.length <= 100 && /^[A-Za-z0-9_-]+$/.test(id))),
        "Lista de servicios invalida",
      ),
    date: z
      .string({ error: "Requerido" })
      .trim()
      .refine(isBusinessDate, "Fecha invalida (YYYY-MM-DD)"),
  })
  .refine((value) => value.serviceIds === undefined || value.serviceIds.includes(value.serviceId), {
    message: "serviceId debe estar incluido en serviceIds",
    path: ["serviceIds"],
  });

export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;
