import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { env } from "@/lib/env";

import { platformIdentifierSchema } from "./identifiers";

/**
 * Ludwitt OAuth 2.0 (authorization code + PKCE).
 *
 * This is how learners actually reach FinLearnersLab. The platform issues no
 * launch JWT — sign-in is an ordinary OAuth redirect, and the code exchange
 * happens server-to-server so `client_secret` never leaves the server.
 *
 * `server-only`, so importing any of this from a Client Component is a build
 * error rather than a leaked credential.
 */

/**
 * Scopes requested at sign-in.
 *
 * Deliberately `profile` alone. `credits:read` / `credits:spend` exist and the
 * app is registered for them, but FinLearnersLab computes every figure with pure
 * tested functions and makes no AI calls — asking a learner to grant spending
 * permission the app cannot use would be asking for power we have no use for.
 * Add scopes here (and re-authorise) if that ever changes.
 */
export const REQUESTED_SCOPES = ["profile"] as const;

/** How long a sign-in attempt may sit unfinished before its state expires. */
const TRANSACTION_TTL_SECONDS = 10 * 60;

export const OAUTH_TRANSACTION_COOKIE = "finlearnerslab_oauth";

// ---------------------------------------------------------------------------
// The sign-in transaction: CSRF state + PKCE verifier
// ---------------------------------------------------------------------------

export interface OAuthTransaction {
  readonly state: string;
  readonly codeVerifier: string;
}

/** Base64url without padding, which is what PKCE and OAuth state both want. */
function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function createTransaction(): OAuthTransaction {
  return {
    state: randomToken(32),
    // PKCE requires 43–128 characters; 32 random bytes base64url is 43.
    codeVerifier: randomToken(32),
  };
}

/** `code_challenge = base64url(sha256(code_verifier))`, per S256. */
export function codeChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}

/**
 * Seals a transaction into a cookie value.
 *
 * `state.verifier.expiry.hmac`, signed with the client secret. Signing matters:
 * an httpOnly cookie cannot be READ by script, but a network attacker or a
 * sibling subdomain can still SET one. Without the signature an attacker could
 * plant their own state and complete the flow against their own Ludwitt account,
 * which is precisely the CSRF the `state` parameter exists to prevent.
 */
export function sealTransaction(
  transaction: OAuthTransaction,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const expiresAt = nowSeconds + TRANSACTION_TTL_SECONDS;
  const payload = `${transaction.state}.${transaction.codeVerifier}.${expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

export function openTransaction(
  sealed: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): OAuthTransaction | null {
  if (!sealed) return null;

  const parts = sealed.split(".");
  if (parts.length !== 4) return null;

  const [state, codeVerifier, expiry, signature] = parts as [
    string,
    string,
    string,
    string,
  ];
  const payload = `${state}.${codeVerifier}.${expiry}`;

  if (!verify(payload, signature)) return null;

  const expiresAt = Number.parseInt(expiry, 10);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowSeconds) return null;

  return { state, codeVerifier };
}

function sign(payload: string): string {
  return createHash("sha256")
    .update(`${env.ludwitt.clientSecret}:${payload}`)
    .digest("base64url");
}

function verify(payload: string, signature: string): boolean {
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  // Constant-time, and length-checked first because timingSafeEqual throws on
  // a length mismatch.
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Compares two `state` values without leaking their contents through timing. */
export function statesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// ---------------------------------------------------------------------------
// Step 1 — the authorize redirect
// ---------------------------------------------------------------------------

export function buildAuthorizeUrl(transaction: OAuthTransaction): string {
  const url = new URL("/oauth/authorize", env.ludwitt.oauthBase);

  url.searchParams.set("client_id", env.ludwitt.clientId);
  url.searchParams.set("redirect_uri", env.ludwitt.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", REQUESTED_SCOPES.join(" "));
  url.searchParams.set("state", transaction.state);
  url.searchParams.set("code_challenge", codeChallenge(transaction.codeVerifier));
  url.searchParams.set("code_challenge_method", "S256");

  return url.toString();
}

// ---------------------------------------------------------------------------
// Step 2 — token exchange, and refresh
// ---------------------------------------------------------------------------

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1),
  expires_in: z.int().positive(),
  refresh_token: z.string().min(1),
  scope: z.string().default(""),
});

export type LudwittTokens = z.infer<typeof tokenResponseSchema>;

export type OAuthFailure =
  | "EXCHANGE_FAILED"
  | "MALFORMED_RESPONSE"
  | "NETWORK_ERROR";

export type OAuthResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: OAuthFailure };

/** Per-request timeout. A hung platform must not hang a learner's sign-in. */
const OAUTH_TIMEOUT_MS = 10_000;

async function postToken(
  body: Record<string, string>,
  fetchImpl: typeof fetch,
): Promise<OAuthResult<LudwittTokens>> {
  let response: Response;
  try {
    response = await fetchImpl(new URL("/api/oauth/token", env.ludwitt.oauthBase), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
  } catch {
    // The underlying error can embed the request URL and body; not propagated.
    return { ok: false, reason: "NETWORK_ERROR" };
  }

  if (!response.ok) {
    // The body carries `error` / `error_description`. Neither is shown to the
    // learner, and the status is logged without the body, which could echo the
    // authorization code.
    console.warn(`[oauth] token endpoint returned HTTP ${response.status}`);
    return { ok: false, reason: "EXCHANGE_FAILED" };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { ok: false, reason: "MALFORMED_RESPONSE" };
  }

  const parsed = tokenResponseSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "MALFORMED_RESPONSE" };

  return { ok: true, value: parsed.data };
}

export async function exchangeAuthorizationCode(
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthResult<LudwittTokens>> {
  return postToken(
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: env.ludwitt.redirectUri,
      client_id: env.ludwitt.clientId,
      client_secret: env.ludwitt.clientSecret,
      code_verifier: codeVerifier,
    },
    fetchImpl,
  );
}

/**
 * Exchanges a refresh token for a new pair.
 *
 * The old refresh token is single-use — the caller MUST persist the new one, or
 * the next refresh replays a spent token, which the platform treats as theft and
 * revokes every token for this (user, app) pair.
 */
export async function refreshTokens(
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthResult<LudwittTokens>> {
  return postToken(
    {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: env.ludwitt.clientId,
      client_secret: env.ludwitt.clientSecret,
    },
    fetchImpl,
  );
}

// ---------------------------------------------------------------------------
// Step 3 — identity
// ---------------------------------------------------------------------------

const userinfoSchema = z.object({
  sub: platformIdentifierSchema,
  email: z.string().trim().min(3).refine((value) => value.includes("@")),
  name: z.string().optional(),
  picture: z.string().optional(),
});

export type LudwittUserinfo = z.infer<typeof userinfoSchema>;

export async function fetchUserinfo(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthResult<LudwittUserinfo>> {
  let response: Response;
  try {
    response = await fetchImpl(
      new URL("/api/oauth/userinfo", env.ludwitt.oauthBase),
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
      },
    );
  } catch {
    return { ok: false, reason: "NETWORK_ERROR" };
  }

  if (!response.ok) {
    console.warn(`[oauth] userinfo returned HTTP ${response.status}`);
    return { ok: false, reason: "EXCHANGE_FAILED" };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { ok: false, reason: "MALFORMED_RESPONSE" };
  }

  const parsed = userinfoSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "MALFORMED_RESPONSE" };

  return { ok: true, value: parsed.data };
}

// ---------------------------------------------------------------------------
// Step 5 — revocation
// ---------------------------------------------------------------------------

/**
 * Revokes a token on sign-out (RFC 7009).
 *
 * Best-effort: the platform always answers 200 for a syntactically valid
 * request, and a failure here must never stop a learner signing out locally.
 */
export async function revokeToken(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  try {
    await fetchImpl(new URL("/api/oauth/revoke", env.ludwitt.oauthBase), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token,
        client_id: env.ludwitt.clientId,
        client_secret: env.ludwitt.clientSecret,
      }).toString(),
      signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    });
  } catch {
    // Nothing to do — the local session is cleared regardless.
  }
}
