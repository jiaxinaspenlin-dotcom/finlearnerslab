import { describe, expect, it } from "vitest";

import {
  createSyntheticLaunchToken,
  isDevLaunchAvailable,
  syntheticEmail,
  syntheticUserId,
} from "@/lib/dev/synthetic-launch";
import { parseServerEnv, type EnvSource } from "@/lib/env-schema";
import { verifyLaunchToken } from "@/lib/ludwitt/jwt";

/**
 * The development launcher must be impossible to reach in production.
 *
 * There are two independent guards, and both are tested here:
 *   1. `parseServerEnv` refuses to start at all when ENABLE_DEV_LAUNCH=true in
 *      production.
 *   2. `isDevLaunchAvailable` requires BOTH a non-production NODE_ENV and the
 *      explicit flag — so the route stays closed even if rule 1 were loosened.
 */

const APP_ID = "11111111-1111-4111-8111-111111111111";
const SECRET = "test-jwt-secret-not-a-real-credential";

const BASE: EnvSource = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://user@localhost:5432/finlearnerslab_dev?schema=public",
  LUDWITT_ENV: "sandbox",
  LUDWITT_APP_ID: APP_ID,
  LUDWITT_API_KEY: "synthetic-api-key",
  LUDWITT_JWT_SECRET: SECRET,
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  ENABLE_DEV_LAUNCH: "true",
};

const envWith = (overrides: EnvSource) =>
  parseServerEnv({ ...BASE, ...overrides });

describe("isDevLaunchAvailable", () => {
  it("is available in development with the flag enabled", () => {
    expect(isDevLaunchAvailable(envWith({}))).toBe(true);
  });

  it("is available in test with the flag enabled", () => {
    expect(isDevLaunchAvailable(envWith({ NODE_ENV: "test" }))).toBe(true);
  });

  it("is unavailable when the flag is disabled, even in development", () => {
    expect(
      isDevLaunchAvailable(envWith({ ENABLE_DEV_LAUNCH: "false" })),
    ).toBe(false);
  });

  it("is unavailable in production", () => {
    const productionEnv = envWith({
      NODE_ENV: "production",
      ENABLE_DEV_LAUNCH: "false",
    });

    expect(productionEnv.isProduction).toBe(true);
    expect(isDevLaunchAvailable(productionEnv)).toBe(false);
  });
});

describe("the application refuses to start with the launcher enabled in production", () => {
  it("throws rather than quietly disabling the launcher", () => {
    expect(() =>
      envWith({ NODE_ENV: "production", ENABLE_DEV_LAUNCH: "true" }),
    ).toThrow(/ENABLE_DEV_LAUNCH must be "false" when NODE_ENV is "production"/);
  });
});

describe("createSyntheticLaunchToken", () => {
  it("refuses to mint a token when the launcher is unavailable", async () => {
    const productionEnv = envWith({
      NODE_ENV: "production",
      ENABLE_DEV_LAUNCH: "false",
    });

    await expect(createSyntheticLaunchToken(productionEnv)).rejects.toThrow(
      /not available/i,
    );
  });

  it("mints a token the real verifier accepts", async () => {
    const env = envWith({});
    const { token, sub, email } = await createSyntheticLaunchToken(env);

    const result = await verifyLaunchToken(token, {
      jwtSecret: SECRET,
      expectedAppId: APP_ID,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.claims.sub).toBe(sub);
    expect(result.claims.email).toBe(email);
    expect(result.claims.appId).toBe(APP_ID);
  });

  it("produces a token that fails against a different app id", async () => {
    const { token } = await createSyntheticLaunchToken(envWith({}));

    const result = await verifyLaunchToken(token, {
      jwtSecret: SECRET,
      expectedAppId: "99999999-9999-4999-8999-999999999999",
    });

    expect(result).toEqual({ ok: false, reason: "APP_ID_MISMATCH" });
  });
});

describe("synthetic identities", () => {
  it("produces a valid, stable UUID for a label", () => {
    const first = syntheticUserId("a");
    const second = syntheticUserId("a");

    expect(first).toBe(second);
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("produces distinct learners for distinct labels", () => {
    expect(syntheticUserId("a")).not.toBe(syntheticUserId("b"));
  });

  it("uses an RFC-reserved example.com address that can never be real", () => {
    expect(syntheticEmail("a")).toBe("finlearnerslab-dev-a@example.com");
    expect(syntheticEmail("a")).toMatch(/@example\.com$/);
  });
});
