import { z } from "zod";
import { isBusinessDate, timeToMinutes } from "./calendar.js";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const businessDateSchema = z
  .string({ error: "Requerido" })
  .trim()
  .refine(isBusinessDate, "Fecha invalida (YYYY-MM-DD)");

export const wallTimeSchema = z
  .string({ error: "Requerido" })
  .trim()
  .regex(TIME_PATTERN, "Formato HH:MM");

const noteSchema = z.string().trim().max(200, "Maximo 200 caracteres").nullish();

export const createCalendarExceptionSchema = z
  .object({
    date: businessDateSchema,
    closed: z.boolean({ error: "Debe ser booleano" }).default(true),
    openTime: wallTimeSchema.nullish(),
    closeTime: wallTimeSchema.nullish(),
    note: noteSchema,
  })
  .superRefine((value, ctx) => {
    if (value.closed) {
      return;
    }

    if (!value.openTime) {
      ctx.addIssue({
        code: "custom",
        message: "Requerido para apertura especial",
        path: ["openTime"],
      });
    }

    if (!value.closeTime) {
      ctx.addIssue({
        code: "custom",
        message: "Requerido para apertura especial",
        path: ["closeTime"],
      });
    }

    if (
      value.openTime &&
      value.closeTime &&
      timeToMinutes(value.openTime) >= timeToMinutes(value.closeTime)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Debe ser anterior a closeTime",
        path: ["openTime"],
      });
    }
  });

export const updateCalendarExceptionSchema = z
  .object({
    closed: z.boolean({ error: "Debe ser booleano" }).optional(),
    openTime: wallTimeSchema.nullish(),
    closeTime: wallTimeSchema.nullish(),
    note: noteSchema,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Debe enviar al menos un campo",
  });

export type CreateCalendarExceptionInput = z.infer<typeof createCalendarExceptionSchema>;
export type UpdateCalendarExceptionInput = z.infer<typeof updateCalendarExceptionSchema>;
