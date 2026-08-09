import "server-only";

import { createHash } from "node:crypto";

import { SignJWT } from "jose";

import type { ServerEnv } from "@/lib/env-schema";

/**
 * Development-only synthetic launch tokens.
 *
 * FinLearnersLab has to be buildable and end-to-end testable before it is registered with
 * Ludwitt, so this mints a launch JWT that the real verifier accepts — signed
 * with the same configured secret, carrying the same claims.
 *
 * This is a DEVELOPMENT AFFORDANCE, NOT A PRODUCTION BACKDOOR. The guard below is
 * the whole reason this file is separate from the route: it can be tested
 * directly, against an explicitly production-shaped environment.
 */

/** Lifetime of a synthetic token. Short, like a real launch token. */
const SYNTHETIC_TOKEN_TTL_SECONDS = 10 * 60;

/**
 * Whether the synthetic launcher may run.
 *
 * BOTH conditions are required. `ENABLE_DEV_LAUNCH` alone is not enough, and a
 * non-production `NODE_ENV` alone is not enough.
 *
 * Note this is belt and braces: `parseServerEnv` already refuses to start at all
 * when `ENABLE_DEV_LAUNCH=true` in production. This function still checks both,
 * so the route stays closed even if that rule were ever loosened.
 */
export function isDevLaunchAvailable(env: ServerEnv): boolean {
  return env.nodeEnv !== "production" && env.enableDevLaunch;
}

/**
 * Derives a stable, synthetic, v4-shaped UUID from a label.
 *
 * Deterministic so that repeated dev launches for the same label resolve to the
 * same learner — which is what makes session resume testable by hand.
 */
export function syntheticUserId(label: string): string {
  const digest = createHash("sha256")
    .update(`finlearnerslab-dev-learner:${label}`)
    .digest("hex");

  const hex = digest.slice(0, 32);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    // Force the version nibble to 4 and the variant nibble to 8, so the result
    // passes the same UUID validation a real `sub` must pass.
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/**
 * A synthetic learner. The address uses `example.com`, which RFC 2606 reserves
 * for exactly this purpose and which can never be a real mailbox.
 */
export function syntheticEmail(label: string): string {
  return `finlearnerslab-dev-${label}@example.com`;
}

export interface SyntheticLaunchToken {
  readonly token: string;
  readonly sub: string;
  readonly email: string;
}

/**
 * Mints a synthetic launch token.
 *
 * Refuses to run unless `isDevLaunchAvailable` passes — checked here as well as
 * at the route, so the guard cannot be bypassed by calling this directly.
 */
export async function createSyntheticLaunchToken(
  env: ServerEnv,
  label = "a",
): Promise<SyntheticLaunchToken> {
  if (!isDevLaunchAvailable(env)) {
    throw new Error("The development launcher is not available.");
  }

  const sub = syntheticUserId(label);
  const email = syntheticEmail(label);
  const key = new TextEncoder().encode(env.ludwitt.jwtSecret);

  const token = await new SignJWT({ email, app_id: env.ludwitt.appId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(`${SYNTHETIC_TOKEN_TTL_SECONDS}s`)
    .sign(key);

  return { token, sub, email };
}
