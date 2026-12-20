import { z } from "zod";
import { METRICS_PERIODS } from "../../shared/contracts.js";
import { businessDateSchema } from "../calendar/schemas.js";

export const metricsQuerySchema = z
  .object({
    period: z.enum(METRICS_PERIODS).default("week"),
    anchorDate: businessDateSchema.optional(),
  })
  .strict();

export type MetricsQuery = z.infer<typeof metricsQuerySchema>;
