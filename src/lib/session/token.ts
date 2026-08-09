import { createHash, randomBytes } from "node:crypto";

/**
 * Opaque session tokens.
 *
 * The browser holds a random token; the database holds only its SHA-256 hash.
 * Read access to the database therefore cannot mint a usable session cookie.
 *
 * The token is opaque on purpose — it encodes no user id, no session id, and no
 * claim. Everything authoritative is looked up server-side from the hash.
 *
 * A plain SHA-256 is correct here (not a password hash): the input is 256 bits of
 * cryptographic randomness, so there is nothing to brute-force and no need for a
 * deliberately slow KDF on every request.
 */

/** 32 bytes of entropy, URL-safe. */
const TOKEN_BYTES = 32;

/** Name of the cookie the browser holds. */
export const SESSION_COOKIE_NAME = "finlearnerslab_session";

export function generateSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
