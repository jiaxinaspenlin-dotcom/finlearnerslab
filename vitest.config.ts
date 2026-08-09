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
  },
  resolve: {
    alias: {
      // See tests/stubs/server-only.ts for why this alias exists.
      "server-only": `${root}tests/stubs/server-only.ts`,
      "@": `${root}src`,
    },
  },
});
