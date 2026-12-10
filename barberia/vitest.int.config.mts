import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["server/**/*.int.test.ts"],
    exclude: ["**/node_modules/**", "dist/**"],
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
