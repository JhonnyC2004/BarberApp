import { z } from "zod";

export const usernameSchema = z
  .string({ error: "Requerido" })
  .trim()
  .min(3, "Minimo 3 caracteres")
  .max(30, "Maximo 30 caracteres")
  .regex(
    /^(?=.*[A-Za-z])[A-Za-z0-9._]+$/,
    "Debe tener al menos una letra y solo letras, numeros, punto o guion bajo",
  );

export const phoneSchema = z
  .string({ error: "Telefono invalido" })
  .trim()
  .regex(/^\+?[0-9]{7,15}$/, "Telefono invalido");

export const passwordSchema = z
  .string({ error: "Requerido" })
  .min(8, "Minimo 8 caracteres")
  .max(128, "Maximo 128 caracteres");

export const registerSchema = z.object({
  username: usernameSchema,
  fullName: z
    .string({ error: "Requerido" })
    .trim()
    .min(1, "Requerido")
    .max(120, "Maximo 120 caracteres"),
  phone: phoneSchema.optional(),
  password: passwordSchema,
});

export const loginSchema = z.object({
  identifier: z
    .string({ error: "Requerido" })
    .trim()
    .min(1, "Requerido")
    .max(120, "Maximo 120 caracteres"),
  password: z.string({ error: "Requerido" }).min(1, "Requerido").max(128, "Maximo 128 caracteres"),
});

export const resetPasswordSchema = z.object({
  newPassword: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
