import { z } from "zod";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_DEV_AUTH_SECRET = "dev-only-insecure-secret-change-me-please-1234";

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function emptyEnvToUndefined(value: unknown): unknown {
  return value === "" ? undefined : value;
}

function parseOrigins(raw: string | undefined): string[] | undefined {
  if (!raw) {
    return undefined;
  }

  const origins = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.length > 0 ? origins : undefined;
}

const businessSchema = z
  .object({
    openTime: z.string().regex(TIME_PATTERN).default("08:00"),
    closeTime: z.string().regex(TIME_PATTERN).default("17:00"),
    bufferMinutes: z.coerce.number().int().min(0).max(60).default(5),
    cancellationWindowHours: z.coerce.number().int().min(0).max(168).default(4),
  })
  .refine((value) => toMinutes(value.openTime) < toMinutes(value.closeTime), {
    message: "openTime must be before closeTime",
    path: ["openTime"],
  });

const authSchema = z.object({
  secret: z.string().min(32).default(DEFAULT_DEV_AUTH_SECRET),
  baseUrl: z.url().default("http://localhost:3000"),
  trustedOrigins: z
    .array(z.url())
    .default(["http://localhost:5173", "http://localhost:3000", "http://localhost:8080"]),
});

const rateLimitSchema = z.object({
  login: z.object({
    max: z.coerce.number().int().min(1).max(1000).default(5),
    windowMs: z.coerce.number().int().min(1000).max(86_400_000).default(60_000),
  }),
  read: z.object({
    max: z.coerce.number().int().min(1).max(1000).default(60),
    windowMs: z.coerce.number().int().min(1000).max(86_400_000).default(60_000),
  }),
  /** S1: escrituras por usuario autenticado (IP para anónimos). */
  write: z.object({
    max: z.coerce.number().int().min(1).max(1000).default(30),
    windowMs: z.coerce.number().int().min(1000).max(86_400_000).default(60_000),
  }),
});

export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

function isLocalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "0.0.0.0" ||
      host === "[::1]" ||
      host.startsWith("127.")
    );
  } catch {
    return false;
  }
}

const MINUTES_PER_DAY = 24 * 60;

const bookingWindowSchema = z.object({
  minLeadMinutes: z.preprocess(
    emptyEnvToUndefined,
    z.coerce.number().int().min(0).max(10_080).default(60),
  ),
  horizonDays: z.preprocess(
    emptyEnvToUndefined,
    z.coerce.number().int().min(1).max(365).default(30),
  ),
});

const configSchema = z
  .object({
    nodeEnv: z.enum(["development", "test", "production"]).default("development"),
    port: z.coerce.number().int().positive().max(65535).default(3000),
    timezone: z.string().min(1).default("America/Guayaquil"),
    business: businessSchema,
    bookingWindow: bookingWindowSchema,
    auth: authSchema,
    rateLimit: rateLimitSchema,
  })
  .superRefine((value, ctx) => {
    if (value.nodeEnv === "production" && value.auth.secret === DEFAULT_DEV_AUTH_SECRET) {
      ctx.addIssue({
        code: "custom",
        message: "BETTER_AUTH_SECRET must be set in production",
        path: ["auth", "secret"],
      });
    }

    if (value.nodeEnv === "production") {
      if (!isHttpsUrl(value.auth.baseUrl)) {
        ctx.addIssue({
          code: "custom",
          message: "BETTER_AUTH_URL must use https:// in production",
          path: ["auth", "baseUrl"],
        });
      }
      if (isLocalOrigin(value.auth.baseUrl)) {
        ctx.addIssue({
          code: "custom",
          message: "BETTER_AUTH_URL must not point to a local host in production",
          path: ["auth", "baseUrl"],
        });
      }
      if (value.auth.trustedOrigins.some((origin) => !isHttpsUrl(origin))) {
        ctx.addIssue({
          code: "custom",
          message: "TRUSTED_ORIGINS must use https:// in production",
          path: ["auth", "trustedOrigins"],
        });
      }
      if (value.auth.trustedOrigins.some(isLocalOrigin)) {
        ctx.addIssue({
          code: "custom",
          message: "TRUSTED_ORIGINS must not include localhost in production",
          path: ["auth", "trustedOrigins"],
        });
      }
    }

    if (value.bookingWindow.minLeadMinutes > value.bookingWindow.horizonDays * MINUTES_PER_DAY) {
      ctx.addIssue({
        code: "custom",
        message: "minLeadMinutes must not exceed horizonDays * 1440",
        path: ["bookingWindow", "minLeadMinutes"],
      });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return configSchema.parse({
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    timezone: env.TZ,
    business: {
      openTime: env.BUSINESS_OPEN_TIME,
      closeTime: env.BUSINESS_CLOSE_TIME,
      bufferMinutes: env.BUSINESS_BUFFER_MINUTES,
      cancellationWindowHours: env.CANCELLATION_WINDOW_HOURS,
    },
    bookingWindow: {
      minLeadMinutes: env.BOOKING_MIN_LEAD_MINUTES,
      horizonDays: env.BOOKING_HORIZON_DAYS,
    },
    auth: {
      secret: env.BETTER_AUTH_SECRET,
      baseUrl: env.BETTER_AUTH_URL,
      trustedOrigins: parseOrigins(env.TRUSTED_ORIGINS),
    },
    rateLimit: {
      login: {
        max: env.RATE_LIMIT_LOGIN_MAX,
        windowMs: env.RATE_LIMIT_LOGIN_WINDOW_MS,
      },
      read: {
        max: env.RATE_LIMIT_READ_MAX,
        windowMs: env.RATE_LIMIT_READ_WINDOW_MS,
      },
      write: {
        max: env.RATE_LIMIT_WRITE_MAX,
        windowMs: env.RATE_LIMIT_WRITE_WINDOW_MS,
      },
    },
  });
}
