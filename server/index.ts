import "dotenv/config";
import path from "node:path";
import express from "express";
import { createApp } from "./app.js";
import { loadConfig } from "./shared/config.js";

const config = loadConfig();
const app = createApp({ config });

if (config.nodeEnv === "production") {
  const clientDir = path.resolve(process.cwd(), "dist/client");
  app.use(express.static(clientDir));
  app.use((req, res, next) => {
    if (req.method !== "GET") {
      next();
      return;
    }
    res.sendFile(path.join(clientDir, "index.html"));
  });
}

app.listen(config.port, () => {
  console.log(`[server] listening on port ${config.port} (${config.nodeEnv})`);
});
