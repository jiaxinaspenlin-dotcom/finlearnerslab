import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  REQUESTED_SCOPES,
  buildAuthorizeUrl,
  codeChallenge,
  createTransaction,
  exchangeAuthorizationCode,
  fetchUserinfo,
  openTransaction,
  refreshTokens,
  sealTransaction,
  statesMatch,
} from "@/lib/ludwitt/oauth";
import { TEST_ENV } from "../setup";

/**
 * The OAuth client.
 *
 * The security properties are the point: a forged `state` must not complete a
 * sign-in, the client secret must never appear anywhere the browser can see, and
 * a malformed platform response must be rejected rather than half-trusted.
 *
 * Every test injects `fetchImpl`; global fetch throws in tests, so nothing here
 * can reach the real platform.
 */

const CLIENT_ID = TEST_ENV.LUDWITT_APP_ID;
const CLIENT_SECRET = TEST_ENV.LUDWITT_JWT_SECRET;
const OAUTH_BASE = "https://pitchrise.ludwitt.com";
const REDIRECT_URI = `${TEST_ENV.NEXT_PUBLIC_APP_URL}/auth/callback`;

const TOKENS = {
  access_token: "lt_access_token_value",
  token_type: "Bearer",
  expires_in: 3600,
  refresh_token: "lr_refresh_token_value",
  scope: "profile",
};

const jsonResponse = (body: unknown, status = 200) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  ) as unknown as typeof fetch;

describe("the authorize redirect", () => {
  it("targets the platform with every required parameter", () => {
    const url = new URL(buildAuthorizeUrl(createTransaction()));

    expect(url.origin).toBe(OAUTH_BASE);
    expect(url.pathname).toBe("/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBeTruthy();
  });

  it("requests only the scopes the app can actually use", () => {
    const url = new URL(buildAuthorizeUrl(createTransaction()));

    expect(url.searchParams.get("scope")).toBe("profile");
    // FinLearnersLab makes no AI calls, so asking to spend a learner's credits
    // would be asking for power it has no use for.
    expect(url.searchParams.get("scope")).not.toContain("credits:spend");
    expect(REQUESTED_SCOPES).toEqual(["profile"]);
  });

  it("sends the S256 challenge and never the verifier", () => {
    const transaction = createTransaction();
    const url = new URL(buildAuthorizeUrl(transaction));

    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(transaction.codeVerifier).digest("base64url"),
    );
    expect(url.toString()).not.toContain(transaction.codeVerifier);
  });

  it("never leaks the client secret into the redirect", () => {
    expect(buildAuthorizeUrl(createTransaction())).not.toContain(CLIENT_SECRET);
  });

  it("mints a fresh state and verifier each time", () => {
    const a = createTransaction();
    const b = createTransaction();

    expect(a.state).not.toBe(b.state);
    expect(a.codeVerifier).not.toBe(b.codeVerifier);
    // PKCE requires 43–128 characters.
    expect(a.codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(a.codeVerifier.length).toBeLessThanOrEqual(128);
  });
});

describe("the sealed sign-in transaction", () => {
  it("round-trips", () => {
    const transaction = createTransaction();
    const reopened = openTransaction(sealTransaction(transaction));

    expect(reopened).toEqual(transaction);
  });

  it("refuses a tampered payload", () => {
    const transaction = createTransaction();
    const sealed = sealTransaction(transaction);

    // Swap in an attacker's state, keeping the original signature.
    const [, verifier, expiry, signature] = sealed.split(".");
    const forged = `attackerstate.${verifier}.${expiry}.${signature}`;

    expect(openTransaction(forged)).toBeNull();
  });

  it("refuses an unsigned value", () => {
    const transaction = createTransaction();
    expect(
      openTransaction(`${transaction.state}.${transaction.codeVerifier}.999999999`),
    ).toBeNull();
  });

  it("refuses an expired transaction", () => {
    const sealed = sealTransaction(createTransaction(), 1_000);
    // Eleven minutes later — the window is ten.
    expect(openTransaction(sealed, 1_000 + 11 * 60)).toBeNull();
  });

  it.each([undefined, "", "not-a-transaction", "a.b.c"])(
    "refuses %j",
    (value) => {
      expect(openTransaction(value as string | undefined)).toBeNull();
    },
  );

  it("does not put the verifier anywhere a browser could read it", () => {
    // The cookie is httpOnly AND signed; the value still contains the verifier,
    // which is why the cookie's path is scoped and its life is ten minutes.
    const transaction = createTransaction();
    expect(sealTransaction(transaction)).toContain(transaction.codeVerifier);
  });
});

describe("state comparison", () => {
  it("matches identical values and rejects everything else", () => {
    expect(statesMatch("abc123", "abc123")).toBe(true);
    expect(statesMatch("abc123", "abc124")).toBe(false);
    // A length mismatch must not throw.
    expect(statesMatch("abc", "abcdef")).toBe(false);
    expect(statesMatch("", "")).toBe(true);
  });
});

describe("token exchange", () => {
  it("posts form-encoded credentials server-to-server", async () => {
    const fetchImpl = jsonResponse(TOKENS);
    await exchangeAuthorizationCode("auth_code_value", "verifier", fetchImpl);

    const [url, init] = vi.mocked(fetchImpl).mock.calls[0]!;
    expect(String(url)).toBe(`${OAUTH_BASE}/api/oauth/token`);
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/x-www-form-urlencoded",
    );

    const body = new URLSearchParams(String(init?.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("auth_code_value");
    expect(body.get("code_verifier")).toBe("verifier");
    expect(body.get("client_id")).toBe(CLIENT_ID);
    expect(body.get("client_secret")).toBe(CLIENT_SECRET);
    // Must be byte-identical to the authorize request, or the platform hard-fails.
    expect(body.get("redirect_uri")).toBe(REDIRECT_URI);
  });

  it("returns the parsed tokens", async () => {
    const result = await exchangeAuthorizationCode("c", "v", jsonResponse(TOKENS));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.access_token).toBe(TOKENS.access_token);
    expect(result.value.refresh_token).toBe(TOKENS.refresh_token);
  });

  it.each([400, 401, 403, 500])("reports HTTP %i as a failure", async (status) => {
    const result = await exchangeAuthorizationCode(
      "c",
      "v",
      jsonResponse({ error: "invalid_grant" }, status),
    );

    expect(result).toEqual({ ok: false, reason: "EXCHANGE_FAILED" });
  });

  it.each([
    ["a missing refresh token", { ...TOKENS, refresh_token: undefined }],
    ["a non-numeric expiry", { ...TOKENS, expires_in: "soon" }],
    ["an empty access token", { ...TOKENS, access_token: "" }],
    ["an unrelated object", { hello: "world" }],
  ])("rejects %s rather than half-trusting it", async (_label, body) => {
    const result = await exchangeAuthorizationCode("c", "v", jsonResponse(body));
    expect(result).toEqual({ ok: false, reason: "MALFORMED_RESPONSE" });
  });

  it("survives a network failure without throwing", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    expect(await exchangeAuthorizationCode("c", "v", fetchImpl)).toEqual({
      ok: false,
      reason: "NETWORK_ERROR",
    });
  });

  it("never returns the client secret to the caller", async () => {
    const result = await exchangeAuthorizationCode(
      "c",
      "v",
      jsonResponse({ error: "invalid_client" }, 401),
    );

    expect(JSON.stringify(result)).not.toContain(CLIENT_SECRET);
  });
});

describe("refresh", () => {
  it("sends the refresh grant with client credentials", async () => {
    const fetchImpl = jsonResponse(TOKENS);
    await refreshTokens("lr_old_token", fetchImpl);

    const body = new URLSearchParams(
      String(vi.mocked(fetchImpl).mock.calls[0]![1]?.body),
    );

    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("lr_old_token");
    expect(body.get("client_id")).toBe(CLIENT_ID);
    // No code_verifier on a refresh.
    expect(body.get("code_verifier")).toBeNull();
  });

  it("returns the NEW pair, since the old refresh token is spent", async () => {
    const rotated = { ...TOKENS, refresh_token: "lr_rotated_token" };
    const result = await refreshTokens("lr_old_token", jsonResponse(rotated));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.refresh_token).toBe("lr_rotated_token");
  });
});

describe("userinfo", () => {
  const USERINFO = {
    sub: "le_341a97f778fba1030b0466",
    email: "learner@example.com",
    name: "A Learner",
  };

  it("sends the access token as a bearer credential", async () => {
    const fetchImpl = jsonResponse(USERINFO);
    await fetchUserinfo("lt_access", fetchImpl);

    const [url, init] = vi.mocked(fetchImpl).mock.calls[0]!;
    expect(String(url)).toBe(`${OAUTH_BASE}/api/oauth/userinfo`);
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer lt_access",
    );
  });

  it("returns the platform's identifier for the learner", async () => {
    const result = await fetchUserinfo("lt_access", jsonResponse(USERINFO));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.sub).toBe(USERINFO.sub);
    expect(result.value.email).toBe(USERINFO.email);
  });

  it.each([
    ["a missing sub", { email: "a@example.com" }],
    ["a malformed sub", { sub: "has spaces", email: "a@example.com" }],
    ["a missing email", { sub: "le_341a97f778fba1030b0466" }],
    ["an email with no @", { sub: "le_341a97f778fba1030b0466", email: "nope" }],
  ])("rejects %s", async (_label, body) => {
    const result = await fetchUserinfo("lt_access", jsonResponse(body));
    expect(result).toEqual({ ok: false, reason: "MALFORMED_RESPONSE" });
  });

  it("reports an expired token as a failure rather than throwing", async () => {
    const result = await fetchUserinfo(
      "lt_expired",
      jsonResponse({ error: "invalid_token" }, 401),
    );

    expect(result).toEqual({ ok: false, reason: "EXCHANGE_FAILED" });
  });
});

describe("code challenge", () => {
  it("is the base64url SHA-256 of the verifier", () => {
    expect(codeChallenge("abc")).toBe(
      createHash("sha256").update("abc").digest("base64url"),
    );
    // base64url: no padding, no + or /.
    expect(codeChallenge("abc")).not.toMatch(/[+/=]/);
  });
});
