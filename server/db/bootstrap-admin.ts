import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Role, UserStatus } from "@prisma/client";
import { z } from "zod";
import { auth } from "../auth/auth.js";
import { phoneSchema, usernameSchema } from "../auth/schemas.js";
import { logger } from "../shared/logger.js";
import { prisma } from "./prisma.js";

const FORBIDDEN_DEV_PASSWORDS = new Set(["admin1234", "barbero1234", "cliente1234"]);

export const bootstrapAdminEnvSchema = z.object({
  username: usernameSchema.transform((value) => value.toLowerCase()),
  password: z
    .string({ error: "ADMIN_PASSWORD requerido" })
    .min(12, "ADMIN_PASSWORD debe tener al menos 12 caracteres")
    .max(128, "ADMIN_PASSWORD demasiado larga")
    .refine(
      (value) => !FORBIDDEN_DEV_PASSWORDS.has(value.toLowerCase()),
      "ADMIN_PASSWORD no puede usar una contraseña de desarrollo",
    ),
  name: z
    .string({ error: "ADMIN_NAME requerido" })
    .trim()
    .min(2, "ADMIN_NAME debe tener al menos 2 caracteres")
    .max(80, "ADMIN_NAME demasiado largo"),
  phone: phoneSchema,
});

export type BootstrapAdminInput = z.infer<typeof bootstrapAdminEnvSchema>;

export type BootstrapAdminResult =
  { created: false; reason: "already_exists" } | { created: true; userId: string };

export interface BootstrapAdminDeps {
  hasAnyAdmin: () => Promise<boolean>;
  hasConflictingUser: (username: string, phone: string) => Promise<boolean>;
  createAdmin: (input: BootstrapAdminInput) => Promise<string>;
}

const defaultDeps: BootstrapAdminDeps = {
  async hasAnyAdmin() {
    const existing = await prisma.user.findFirst({
      where: { role: Role.ADMIN },
      select: { id: true },
    });
    return existing !== null;
  },
  async hasConflictingUser(username, phone) {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ username: { equals: username, mode: "insensitive" } }, { phone }],
      },
      select: { id: true },
    });
    return existing !== null;
  },
  async createAdmin(input) {
    const result = await auth.api.signUpEmail({
      body: {
        email: `${input.username}@barberia.local`,
        password: input.password,
        name: input.name,
        username: input.username,
        phone: input.phone,
      },
    });

    await prisma.session.deleteMany({ where: { userId: result.user.id } });
    await prisma.user.update({
      where: { id: result.user.id },
      data: { role: Role.ADMIN, status: UserStatus.ACTIVE },
    });

    return result.user.id;
  },
};

/**
 * Crea el administrador inicial únicamente si no existe ningún usuario con rol
 * `ADMIN`. Nunca sobrescribe ni reactiva cuentas existentes ni usa credenciales
 * por defecto (INC-16 / P3).
 */
export async function bootstrapInitialAdmin(
  env: NodeJS.ProcessEnv = process.env,
  deps: BootstrapAdminDeps = defaultDeps,
): Promise<BootstrapAdminResult> {
  if (await deps.hasAnyAdmin()) {
    return { created: false, reason: "already_exists" };
  }

  const input = bootstrapAdminEnvSchema.parse({
    username: env.ADMIN_USERNAME,
    password: env.ADMIN_PASSWORD,
    name: env.ADMIN_NAME,
    phone: env.ADMIN_PHONE,
  });

  if (await deps.hasConflictingUser(input.username, input.phone)) {
    throw new Error("ADMIN_USERNAME o ADMIN_PHONE ya pertenece a otro usuario existente");
  }

  const userId = await deps.createAdmin(input);
  return { created: true, userId };
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isExecutedDirectly()) {
  bootstrapInitialAdmin()
    .then(async (result) => {
      if (result.created) {
        logger.info("admin_bootstrap_created", { userId: result.userId });
      } else {
        logger.info("admin_bootstrap_skipped", { reason: result.reason });
      }
      await prisma.$disconnect();
    })
    .catch(async (error: unknown) => {
      logger.error("admin_bootstrap_failed", {
        errorName: error instanceof Error ? error.name : typeof error,
      });
      await prisma.$disconnect();
      process.exit(1);
    });
}
