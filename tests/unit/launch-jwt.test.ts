import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";

import { verifyLaunchToken } from "@/lib/ludwitt/jwt";

/**
 * The launch-token verification matrix.
 *
 * Each case corresponds to one of the sixteen validation rules in the
 * integration contract. These are unit tests over the verifier itself, so they
 * cover the crypto and claim rules exhaustively without a server or a database.
 */

const SECRET = "test-jwt-secret-not-a-real-credential";
const WRONG_SECRET = "a-completely-different-secret-value";
const APP_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_APP_ID = "99999999-9999-4999-8999-999999999999";
const SUB = "22222222-2222-4222-8222-222222222222";
const EMAIL = "learner@example.com";

const OPTIONS = { jwtSecret: SECRET, expectedAppId: APP_ID };

const key = (secret: string) => new TextEncoder().encode(secret);

/**
 * Signs a token with arbitrary claims, bypassing jose's convenience setters so a
 * claim can be genuinely OMITTED rather than merely blanked.
 */
async function sign(
  claims: Record<string, unknown>,
  { secret = SECRET, alg = "HS256" }: { secret?: string; alg?: string } = {},
): Promise<string> {
  return new SignJWT(claims).setProtectedHeader({ alg }).sign(key(secret));
}

const now = () => Math.floor(Date.now() / 1000);

function validClaims(overrides: Record<string, unknown> = {}) {
  return {
    sub: SUB,
    email: EMAIL,
    app_id: APP_ID,
    iat: now(),
    exp: now() + 3600,
    ...overrides,
  };
}

describe("verifyLaunchToken — the happy path", () => {
  it("accepts a valid HS256 launch token", async () => {
    const result = await verifyLaunchToken(await sign(validClaims()), OPTIONS);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.claims.sub).toBe(SUB);
    expect(result.claims.email).toBe(EMAIL);
    expect(result.claims.appId).toBe(APP_ID);
    expect(typeof result.claims.issuedAt).toBe("number");
    expect(typeof result.claims.expiresAt).toBe("number");
  });

  it("accepts a token that expires in one second", async () => {
    const result = await verifyLaunchToken(
      await sign(validClaims({ exp: now() + 1 })),
      OPTIONS,
    );
    expect(result.ok).toBe(true);
  });
});

describe("verifyLaunchToken — token presence and shape", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty string", ""],
    ["whitespace", "   "],
  ])("rejects a %s token as MISSING_TOKEN", async (_label, token) => {
    const result = await verifyLaunchToken(token, OPTIONS);
    expect(result).toEqual({ ok: false, reason: "MISSING_TOKEN" });
  });

  it.each([
    ["not a JWT at all", "definitely-not-a-jwt"],
    ["too few segments", "header.payload"],
    ["garbage segments", "aaa.bbb.ccc"],
    ["JSON but not a JWT", '{"sub":"x"}'],
  ])("rejects %s as MALFORMED", async (_label, token) => {
    const result = await verifyLaunchToken(token, OPTIONS);
    expect(result).toEqual({ ok: false, reason: "MALFORMED" });
  });
});

describe("verifyLaunchToken — signature and algorithm", () => {
  it("rejects a token signed with the wrong secret", async () => {
    const token = await sign(validClaims(), { secret: WRONG_SECRET });
    const result = await verifyLaunchToken(token, OPTIONS);

    expect(result).toEqual({ ok: false, reason: "BAD_SIGNATURE" });
  });

  it("rejects an unsecured token using alg:none", async () => {
    // Hand-built, because no signing library will produce this willingly.
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" }))
      .toString("base64url");
    const payload = Buffer.from(JSON.stringify(validClaims())).toString(
      "base64url",
    );

    const result = await verifyLaunchToken(`${header}.${payload}.`, OPTIONS);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("UNSUPPORTED_ALGORITHM");
  });

  it.each(["HS384", "HS512"])(
    "rejects algorithm substitution to %s even with the correct secret",
    async (alg) => {
      const token = await sign(validClaims(), { alg });
      const result = await verifyLaunchToken(token, OPTIONS);

      expect(result).toEqual({ ok: false, reason: "UNSUPPORTED_ALGORITHM" });
    },
  );
});

describe("verifyLaunchToken — expiry", () => {
  it("rejects an expired token", async () => {
    const token = await sign(validClaims({ exp: now() - 60 }));
    const result = await verifyLaunchToken(token, OPTIONS);

    expect(result).toEqual({ ok: false, reason: "EXPIRED" });
  });

  it("rejects a token that expired one second ago", async () => {
    const token = await sign(validClaims({ exp: now() - 1 }));
    const result = await verifyLaunchToken(token, OPTIONS);

    expect(result).toEqual({ ok: false, reason: "EXPIRED" });
  });
});

describe("verifyLaunchToken — required claims", () => {
  /**
   * `jose` does NOT raise an error for a missing `exp` or `iat` — it validates
   * `exp` only when present. These cases exist because that was verified against
   * the library rather than assumed.
   */
  it.each(["sub", "email", "app_id", "iat", "exp"])(
    "rejects a token missing %s",
    async (claim) => {
      const claims = validClaims();
      delete (claims as Record<string, unknown>)[claim];

      const result = await verifyLaunchToken(await sign(claims), OPTIONS);

      expect(result).toEqual({ ok: false, reason: "MISSING_CLAIM" });
    },
  );

  it.each([
    ["empty sub", { sub: "" }],
    ["empty email", { email: "" }],
    ["email with no @", { email: "not-an-email" }],
    ["null sub", { sub: null }],
  ])("rejects %s as MISSING_CLAIM", async (_label, overrides) => {
    const result = await verifyLaunchToken(
      await sign(validClaims(overrides)),
      OPTIONS,
    );
    expect(result).toEqual({ ok: false, reason: "MISSING_CLAIM" });
  });

  /**
   * `iat` and `exp` are registered claims with a defined type, so jose rejects a
   * non-numeric value during verification — before our own claim check runs. The
   * token is still refused; only the reason code differs, and MALFORMED is the
   * honest description of a token whose registered claims are the wrong type.
   */
  it.each([
    ["non-numeric iat", { iat: "yesterday" }],
    ["non-numeric exp", { exp: "tomorrow" }],
  ])("rejects %s as MALFORMED", async (_label, overrides) => {
    const result = await verifyLaunchToken(
      await sign(validClaims(overrides)),
      OPTIONS,
    );
    expect(result).toEqual({ ok: false, reason: "MALFORMED" });
  });
});

describe("verifyLaunchToken — identifier shape", () => {
  /**
   * The platform issues prefixed opaque identifiers, not UUIDs, so these are
   * charset-and-length checks. A UUID still passes — the accepted alphabet is a
   * superset of it — but so does `le_341a97f778fba1030b0466`.
   */
  it.each([
    ["a platform identifier", "le_341a97f778fba1030b0466"],
    ["a UUID", "22222222-2222-4222-8222-222222222222"],
    ["a long opaque token", "usr_0123456789abcdefABCDEF-_0123"],
  ])("accepts %s as sub", async (_label, sub) => {
    const result = await verifyLaunchToken(
      await sign(validClaims({ sub })),
      OPTIONS,
    );
    expect(result.ok).toBe(true);
  });

  it.each([
    ["too short", "le_1"],
    ["a path separator", "le_341a97/../../etc"],
    ["a query character", "le_341a97?x=1"],
    ["whitespace", "le_341 a97f778fba1030"],
    ["an empty-ish value", "       "],
    ["over-long", `le_${"a".repeat(200)}`],
  ])("rejects %s as sub", async (_label, sub) => {
    const result = await verifyLaunchToken(
      await sign(validClaims({ sub })),
      OPTIONS,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects a malformed app_id", async () => {
    const result = await verifyLaunchToken(
      await sign(validClaims({ app_id: "not a valid id" })),
      OPTIONS,
    );
    expect(result).toEqual({ ok: false, reason: "INVALID_IDENTIFIER" });
  });

  it("accepts the platform's real app id format", async () => {
    const appId = "le_341a97f778fba1030b0466";
    const result = await verifyLaunchToken(
      await sign(validClaims({ app_id: appId })),
      { jwtSecret: SECRET, expectedAppId: appId },
    );
    expect(result.ok).toBe(true);
  });
});

describe("verifyLaunchToken — app binding", () => {
  it("rejects a well-formed token issued for a different app", async () => {
    const result = await verifyLaunchToken(
      await sign(validClaims({ app_id: OTHER_APP_ID })),
      OPTIONS,
    );

    expect(result).toEqual({ ok: false, reason: "APP_ID_MISMATCH" });
  });

  it("requires a byte-exact match, not a case-insensitive one", async () => {
    // A UUID containing hex LETTERS, so that changing case actually changes the
    // string. (An all-digit UUID would make this assertion vacuous.)
    const lower = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const upper = lower.toUpperCase();
    expect(upper).not.toBe(lower);

    const result = await verifyLaunchToken(
      await sign(validClaims({ app_id: upper })),
      { jwtSecret: SECRET, expectedAppId: lower },
    );

    expect(result).toEqual({ ok: false, reason: "APP_ID_MISMATCH" });
  });

  it("accepts the configured app id when it matches exactly", async () => {
    const appId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const result = await verifyLaunchToken(
      await sign(validClaims({ app_id: appId })),
      { jwtSecret: SECRET, expectedAppId: appId },
    );

    expect(result.ok).toBe(true);
  });
});

describe("verifyLaunchToken — the token never escapes", () => {
  it("never returns the raw token in a success result", async () => {
    const token = await sign(validClaims());
    const result = await verifyLaunchToken(token, OPTIONS);

    expect(JSON.stringify(result)).not.toContain(token);
  });

  it("never returns the raw token in a failure result", async () => {
    const token = await sign(validClaims(), { secret: WRONG_SECRET });
    const result = await verifyLaunchToken(token, OPTIONS);

    expect(JSON.stringify(result)).not.toContain(token);
  });

  it("never returns the signing secret", async () => {
    const result = await verifyLaunchToken(await sign(validClaims()), OPTIONS);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });
});
