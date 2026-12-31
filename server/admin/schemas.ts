import { z } from "zod";
import { USER_STATUSES } from "../../shared/contracts.js";

/** El estado se fija desde el servidor; el payload no admite rol ni otros campos. */
export const updateUserStatusSchema = z
  .object({
    status: z.enum(USER_STATUSES, { error: "Debe ser ACTIVE o INACTIVE" }),
  })
  .strict();

/** Comisión configurable por barbero: entero 0..100 o null para limpiar (Fase B). */
export const updateUserCommissionSchema = z
  .object({
    commissionPercent: z
      .number({ error: "Debe ser un número entero entre 0 y 100 o null" })
      .int("Debe ser un número entero")
      .min(0, "Mínimo 0%")
      .max(100, "Máximo 100%")
      .nullable(),
  })
  .strict();

/** Ids reales son de Better Auth; se admite `-`/`_` para los tests de contrato. */
export const adminUserIdParamsSchema = z
  .object({
    id: z
      .string({ error: "Requerido" })
      .trim()
      .min(1, "Requerido")
      .max(128, "Maximo 128 caracteres")
      .regex(/^[A-Za-z0-9_-]+$/, "Id invalido"),
  })
  .strict();

export const adminUsersQuerySchema = z
  .object({
    scope: z.enum(["all", "staff", "clients"]).optional(),
  })
  .strict();

export const adminClientsQuerySchema = z
  .object({
    q: z.string().trim().max(80, "Maximo 80 caracteres").optional(),
    status: z.enum(USER_STATUSES).optional(),
  })
  .strict();

export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type UpdateUserCommissionInput = z.infer<typeof updateUserCommissionSchema>;
export type AdminUserIdParams = z.infer<typeof adminUserIdParamsSchema>;
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminClientsQuery = z.infer<typeof adminClientsQuerySchema>;
