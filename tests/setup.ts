import { beforeEach } from "vitest";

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
  DATABASE_URL:
    process.env["TEST_DATABASE_URL"] ??
    "postgresql://postgres:postgres@localhost:5432/finlab_test?schema=public",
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

// Restore the baseline between tests so a test that deliberately corrupts the
// environment cannot contaminate the next one.
beforeEach(applyTestEnv);
