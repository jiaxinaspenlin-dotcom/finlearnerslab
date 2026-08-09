import { beforeEach } from "vitest";

import { TEST_DATABASE_URL } from "./support/test-database-url";

/**
 * Baseline test environment.
 *
 * Every value here is SYNTHETIC and obviously so. Tests must never depend on the
 * developer's real `.env`, and CI must never need real Ludwitt credentials — so
 * the suite defines its own environment rather than loading one from disk.
 *
 * Individual tests that exercise environment validation build their own input
 * objects and call `parseServerEnv` directly, so they are unaffected by this.
 */
export const TEST_ENV = {
  NODE_ENV: "test",
  DATABASE_URL: TEST_DATABASE_URL,
  LUDWITT_ENV: "sandbox",
  LUDWITT_APP_ID: "11111111-1111-4111-8111-111111111111",
  LUDWITT_API_KEY: "test-api-key-not-a-real-credential",
  LUDWITT_JWT_SECRET: "test-jwt-secret-not-a-real-credential",
  LUDWITT_SANDBOX_API_BASE: "https://sandbox.api.ludwitt.hult/v1",
  LUDWITT_PRODUCTION_API_BASE: "https://api.ludwitt.hult/v1",
  LUDWITT_LAUNCHER_URL: "",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  ENABLE_DEV_LAUNCH: "true",
} as const satisfies Record<string, string>;

function applyTestEnv(): void {
  for (const [key, value] of Object.entries(TEST_ENV)) {
    process.env[key] = value;
  }
}

applyTestEnv();

/**
 * Hard guard against real network traffic.
 *
 * CI must not depend on Ludwitt uptime, and a test that silently reached the
 * real platform would be both flaky and wrong. Tests that exercise HTTP pass an
 * explicit `fetchImpl` mock; anything that calls global `fetch` fails loudly here
 * instead of opening a socket.
 */
const NETWORK_BLOCKED = () => {
  throw new Error(
    "Real network access is disabled in tests. Pass an explicit `fetchImpl` mock " +
      "to the Ludwitt client instead of relying on global fetch.",
  );
};

globalThis.fetch = NETWORK_BLOCKED as unknown as typeof fetch;

// Restore the baseline between tests so a test that deliberately corrupts the
// environment cannot contaminate the next one.
beforeEach(() => {
  applyTestEnv();
  globalThis.fetch = NETWORK_BLOCKED as unknown as typeof fetch;
});
