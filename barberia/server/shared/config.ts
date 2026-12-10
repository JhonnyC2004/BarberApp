import { z } from "zod";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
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

const configSchema = z.object({
  nodeEnv: z.enum(["development", "test", "production"]).default("development"),
  port: z.coerce.number().int().positive().max(65535).default(3000),
  timezone: z.string().min(1).default("America/Guayaquil"),
  business: businessSchema,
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
  });
}
