import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createApp } from "./app.js";
import { prisma } from "./db/prisma.js";
import { loadConfig } from "./shared/config.js";
import { logger } from "./shared/logger.js";

const config = loadConfig();
const candidateClientDir = path.resolve(process.cwd(), "dist/client");
const shouldServeClient =
  (config.nodeEnv === "production" || process.env.SERVE_CLIENT === "true") &&
  fs.existsSync(candidateClientDir);

const app = createApp({
  config,
  checkDb: async () => {
    await prisma.$queryRaw`SELECT 1`;
  },
  ...(shouldServeClient ? { clientDir: candidateClientDir } : {}),
});

const server = app.listen(config.port, () => {
  logger.info("server_started", {
    port: config.port,
    nodeEnv: config.nodeEnv,
    serveClient: shouldServeClient,
  });
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info("server_stopping", { signal });

  const forceTimer = setTimeout(() => {
    logger.error("server_shutdown_timeout", { signal });
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async (closeError) => {
    try {
      await prisma.$disconnect();
    } catch {
      // Ignorado al cerrar el proceso.
    }
    clearTimeout(forceTimer);
    if (closeError) {
      logger.error("server_close_failed", { signal });
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
