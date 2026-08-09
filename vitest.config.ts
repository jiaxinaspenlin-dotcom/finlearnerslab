import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    // Playwright specs are driven by `npm run test:e2e`, not Vitest.
    exclude: ["node_modules/**", "e2e/**", ".next/**"],
    setupFiles: ["tests/setup.ts"],
    restoreMocks: true,
    unstubEnvs: true,

    // Integration tests share one PostgreSQL database and truncate it between
    // tests. Run files one at a time so a reset in one file cannot delete rows
    // another file is mid-way through using. The whole suite takes a few
    // seconds, so this costs nothing worth having.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      // See tests/stubs/server-only.ts for why this alias exists.
      "server-only": `${root}tests/stubs/server-only.ts`,
      "@": `${root}src`,
    },
  },
});
