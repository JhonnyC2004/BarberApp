import { z } from "zod";

export const MAX_PRICE_CENTS = 1_000_000;

export const serviceNameSchema = z
  .string({ error: "Requerido" })
  .trim()
  .min(1, "Requerido")
  .max(80, "Maximo 80 caracteres");

export const durationMinSchema = z
  .number({ error: "Requerido" })
  .int("Debe ser un entero")
  .min(15, "Minimo 15 minutos")
  .max(30, "Maximo 30 minutos");

export const priceCentsSchema = z
  .number({ error: "Requerido" })
  .int("Debe ser un entero")
  .min(0, "No puede ser negativo")
  .max(MAX_PRICE_CENTS, "Maximo 10000 USD");

export const activeSchema = z.boolean({ error: "Debe ser booleano" });

export const createServiceSchema = z.object({
  name: serviceNameSchema,
  durationMin: durationMinSchema,
  priceCents: priceCentsSchema,
  active: activeSchema.optional(),
});

export const updateServiceSchema = z
  .object({
    name: serviceNameSchema.optional(),
    durationMin: durationMinSchema.optional(),
    priceCents: priceCentsSchema.optional(),
    active: activeSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Debe enviar al menos un campo",
  });

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
