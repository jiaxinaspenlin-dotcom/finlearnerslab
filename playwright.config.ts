import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env["PLAYWRIGHT_PORT"] ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * End-to-end and accessibility tests.
 *
 * These run against a real Next.js server with a real Postgres database, but the
 * Ludwitt platform API is ALWAYS intercepted (see `e2e/support/`). CI must never
 * depend on external Ludwitt uptime, and never needs real credentials.
 *
 * The suite drives the development-only synthetic launcher, which is why the
 * server below runs with `ENABLE_DEV_LAUNCH=true` and `NODE_ENV != production`.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  retries: process.env["CI"] ? 2 : 0,
  workers: process.env["CI"] ? 1 : undefined,
  reporter: process.env["CI"] ? [["github"], ["html", { open: "never" }]] : [["list"]],

  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Mobile responsiveness is a product requirement, so it is a first-class
      // project rather than an occasional manual check.
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
    },
  ],

  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env["CI"],
    timeout: 120_000,
    env: {
      ENABLE_DEV_LAUNCH: "true",
    },
  },
});
