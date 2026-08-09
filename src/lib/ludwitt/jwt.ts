import "server-only";

import { errors as joseErrors, jwtVerify } from "jose";
import { z } from "zod";

import { isPlatformIdentifier } from "./identifiers";

/**
 * Server-side verification of a Ludwitt/Hult launch token.
 *
 * `jose` is used rather than `jsonwebtoken` specifically because it requires an
 * explicit `algorithms` allowlist. That makes algorithm substitution — including
 * `alg: "none"` — a structural rejection inside the library rather than a check
 * we have to remember to write.
 *
 * Two behaviours are load-bearing and easy to get wrong:
 *
 *  1. `jose` does NOT error on a missing `exp` or `iat`. It validates `exp` only
 *     when the claim is present. Every required claim is therefore checked
 *     explicitly below — verified empirically, not assumed.
 *  2. The raw token never leaves this module. Failures return a REASON CODE, and
 *     nothing in this file logs, returns, or embeds the token itself.
 */

/** The only algorithm a launch token may be signed with. */
const ALLOWED_ALGORITHMS = ["HS256"] as const;

/** Why a launch was refused. Safe to log; carries no token material. */
export type LaunchFailureReason =
  | "MISSING_TOKEN"
  | "MALFORMED"
  | "UNSUPPORTED_ALGORITHM"
  | "BAD_SIGNATURE"
  | "EXPIRED"
  | "MISSING_CLAIM"
  | "INVALID_IDENTIFIER"
  | "APP_ID_MISMATCH";

/** The claims FinLearnersLab relies on, after full verification. */
export interface LaunchClaims {
  /** The learner's stable external identity. This — never email — is the key. */
  readonly sub: string;
  readonly email: string;
  readonly appId: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

export type LaunchVerification =
  | { readonly ok: true; readonly claims: LaunchClaims }
  | { readonly ok: false; readonly reason: LaunchFailureReason };

export interface VerifyLaunchTokenOptions {
  /** The per-app HS256 secret. Never logged, never persisted. */
  readonly jwtSecret: string;
  /** `LUDWITT_APP_ID`. The token's `app_id` must equal this exactly. */
  readonly expectedAppId: string;
}

/**
 * Presence and primitive-type check, run before any format check, so that a
 * missing claim is reported as MISSING_CLAIM rather than as a format failure.
 */
const claimPresenceSchema = z.object({
  sub: z.string().min(1),
  // Deliberately lenient on format: the requirement is that an email claim is
  // PRESENT. Rejecting an unusual-but-valid address supplied by the platform
  // would break a legitimate launch for no security gain.
  email: z.string().trim().min(3).refine((value) => value.includes("@")),
  app_id: z.string().min(1),
  iat: z.number().int(),
  exp: z.number().int(),
});

/**
 * Verifies a launch token end to end.
 *
 * Never throws for an invalid token — an invalid launch is an expected outcome,
 * not an exception. Returns a discriminated result the caller can act on.
 */
export async function verifyLaunchToken(
  token: string | null | undefined,
  options: VerifyLaunchTokenOptions,
): Promise<LaunchVerification> {
  // 1. A token is required.
  if (token === null || token === undefined || token.trim() === "") {
    return { ok: false, reason: "MISSING_TOKEN" };
  }

  const key = new TextEncoder().encode(options.jwtSecret);

  let payload: unknown;
  try {
    // 2–4. Signature, algorithm allowlist, and expiry (when `exp` is present).
    const verified = await jwtVerify(token, key, {
      algorithms: [...ALLOWED_ALGORITHMS],
    });
    payload = verified.payload;
  } catch (error) {
    return { ok: false, reason: mapJoseError(error) };
  }

  // 5–9. Every required claim must be present and of the right primitive type.
  const presence = claimPresenceSchema.safeParse(payload);
  if (!presence.success) {
    return { ok: false, reason: "MISSING_CLAIM" };
  }

  const claims = presence.data;

  // 10–11. `sub` and `app_id` must be well-formed platform identifiers. The
  // platform issues prefixed opaque ids (`le_…`), not UUIDs, so this is a
  // charset-and-length constraint rather than a UUID check — see
  // `./identifiers` for why it is still a constraint and not a free string.
  if (!isPlatformIdentifier(claims.sub)) {
    return { ok: false, reason: "INVALID_IDENTIFIER" };
  }
  if (!isPlatformIdentifier(claims.app_id)) {
    return { ok: false, reason: "INVALID_IDENTIFIER" };
  }

  // 12. The token must be for THIS app.
  if (claims.app_id !== options.expectedAppId) {
    return { ok: false, reason: "APP_ID_MISMATCH" };
  }

  return {
    ok: true,
    claims: {
      sub: claims.sub,
      email: claims.email.trim(),
      appId: claims.app_id,
      issuedAt: claims.iat,
      expiresAt: claims.exp,
    },
  };
}

/**
 * Maps a `jose` failure to a reason code.
 *
 * Codes confirmed against jose v6 rather than recalled: a wrong secret raises
 * ERR_JWS_SIGNATURE_VERIFICATION_FAILED, a non-allowlisted `alg` (including
 * `none`) raises ERR_JOSE_ALG_NOT_ALLOWED, and structurally invalid input
 * raises ERR_JWS_INVALID.
 */
function mapJoseError(error: unknown): LaunchFailureReason {
  if (error instanceof joseErrors.JWTExpired) return "EXPIRED";
  if (error instanceof joseErrors.JOSEAlgNotAllowed) {
    return "UNSUPPORTED_ALGORITHM";
  }
  if (error instanceof joseErrors.JWSSignatureVerificationFailed) {
    return "BAD_SIGNATURE";
  }
  if (
    error instanceof joseErrors.JWSInvalid ||
    error instanceof joseErrors.JWTInvalid
  ) {
    return "MALFORMED";
  }

  // Anything unrecognised is treated as malformed. Failing closed is the only
  // safe default, and the raw error is deliberately not surfaced.
  return "MALFORMED";
}
