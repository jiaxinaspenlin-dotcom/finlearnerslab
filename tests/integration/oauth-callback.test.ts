import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TEST_ENV } from "../setup";
import { disconnectTestDb, resetDatabase, testDb } from "../support/db";

/**
 * The OAuth callback, end to end.
 *
 * This is the door into FinLearnersLab, so the tests that matter are the ones
 * that try to walk through it without a key: a forged state, a replayed code, a
 * missing transaction cookie.
 *
 * The platform is mocked at the module boundary — no test reaches the network.
 */
const exchangeAuthorizationCode = vi.fn();
const fetchUserinfo = vi.fn();

vi.mock("@/lib/ludwitt/oauth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ludwitt/oauth")>(
    "@/lib/ludwitt/oauth",
  );
  return { ...actual, exchangeAuthorizationCode, fetchUserinfo };
});

const { GET: callbackRoute } = await import("@/app/auth/callback/route");
const { GET: signinRoute } = await import("@/app/auth/signin/route");
const {
  OAUTH_TRANSACTION_COOKIE,
  createTransaction,
  sealTransaction,
} = await import("@/lib/ludwitt/oauth");
const { SESSION_COOKIE_NAME, resolveSessionFromToken } = await import(
  "@/lib/session/session"
);

const ORIGIN = "http://localhost:3000";
const LEARNER_SUB = "le_88b21ce4419fa2740c1755";

const TOKENS = {
  access_token: "lt_access",
  token_type: "Bearer",
  expires_in: 3600,
  refresh_token: "lr_refresh",
  scope: "profile",
};

const USERINFO = {
  sub: LEARNER_SUB,
  email: "learner@example.com",
  name: "A Learner",
};

function callbackRequest(
  params: Record<string, string>,
  cookie?: string,
): NextRequest {
  const url = new URL(`${ORIGIN}/auth/callback`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const request = new NextRequest(url);
  if (cookie) request.cookies.set(OAUTH_TRANSACTION_COOKIE, cookie);
  return request;
}

beforeEach(async () => {
  await resetDatabase();
  exchangeAuthorizationCode.mockReset();
  fetchUserinfo.mockReset();
  exchangeAuthorizationCode.mockResolvedValue({ ok: true, value: TOKENS });
  fetchUserinfo.mockResolvedValue({ ok: true, value: USERINFO });
});

afterAll(disconnectTestDb);

// ---------------------------------------------------------------------------

describe("GET /auth/signin", () => {
  it("redirects to the platform and sets a sealed transaction cookie", async () => {
    const response = await signinRoute(new NextRequest(`${ORIGIN}/auth/signin`));

    expect(response.status).toBe(303);

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin).toBe("https://pitchrise.ludwitt.com");
    expect(location.pathname).toBe("/oauth/authorize");

    const cookie = response.cookies.get(OAUTH_TRANSACTION_COOKIE);
    expect(cookie?.value).toBeTruthy();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
  });

  it("puts the state in both the redirect and the cookie", async () => {
    const response = await signinRoute(new NextRequest(`${ORIGIN}/auth/signin`));

    const state = new URL(
      response.headers.get("location") ?? "",
    ).searchParams.get("state");
    const cookie = response.cookies.get(OAUTH_TRANSACTION_COOKIE)?.value ?? "";

    expect(state).toBeTruthy();
    expect(cookie.startsWith(`${state}.`)).toBe(true);
  });

  it("never puts the client secret in the redirect", async () => {
    const response = await signinRoute(new NextRequest(`${ORIGIN}/auth/signin`));
    expect(response.headers.get("location")).not.toContain(
      TEST_ENV.LUDWITT_JWT_SECRET,
    );
  });
});

describe("GET /auth/callback — a genuine sign-in", () => {
  it("creates a learner, a session, and a session cookie", async () => {
    const transaction = createTransaction();

    const response = await callbackRoute(
      callbackRequest(
        { code: "auth_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/labs");

    const identity = await testDb.ludwittIdentity.findUniqueOrThrow({
      where: { ludwittUserId: LEARNER_SUB },
    });
    expect(identity.email).toBe(USERINFO.email);
    expect(await testDb.learningSession.count()).toBe(1);

    const cookie = response.cookies.get(SESSION_COOKIE_NAME);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
  });

  it("issues a session the rest of the app can resolve", async () => {
    const transaction = createTransaction();
    const response = await callbackRoute(
      callbackRequest(
        { code: "auth_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    const resolved = await resolveSessionFromToken(
      response.cookies.get(SESSION_COOKIE_NAME)?.value,
    );

    expect(resolved?.ludwittUserId).toBe(LEARNER_SUB);
    expect(resolved?.email).toBe(USERINFO.email);
  });

  it("exchanges the code with the verifier it issued", async () => {
    const transaction = createTransaction();

    await callbackRoute(
      callbackRequest(
        { code: "auth_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    expect(exchangeAuthorizationCode).toHaveBeenCalledWith(
      "auth_code",
      transaction.codeVerifier,
    );
  });

  it("stores the token pair, and never in the cookie", async () => {
    const transaction = createTransaction();
    const response = await callbackRoute(
      callbackRequest(
        { code: "auth_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    const stored = await testDb.ludwittOAuthToken.findFirstOrThrow();
    expect(stored.accessToken).toBe(TOKENS.access_token);
    expect(stored.refreshToken).toBe(TOKENS.refresh_token);

    const cookieValue = response.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
    expect(cookieValue).not.toContain(TOKENS.access_token);
    expect(cookieValue).not.toContain(TOKENS.refresh_token);
  });

  it("clears the spent transaction cookie", async () => {
    const transaction = createTransaction();
    const response = await callbackRoute(
      callbackRequest(
        { code: "auth_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    expect(response.cookies.get(OAUTH_TRANSACTION_COOKIE)?.value).toBe("");
  });

  it("sends no-referrer, because the URL carries a one-time code", async () => {
    const transaction = createTransaction();
    const response = await callbackRoute(
      callbackRequest(
        { code: "auth_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });
});

describe("GET /auth/callback — everything that must not work", () => {
  it("refuses a state that does not match the sealed one", async () => {
    const transaction = createTransaction();

    // The classic CSRF: an attacker sends a victim to the callback with the
    // attacker's code, hoping to pin the victim to the attacker's account.
    const response = await callbackRoute(
      callbackRequest(
        { code: "attacker_code", state: "attacker-state" },
        sealTransaction(transaction),
      ),
    );

    expect(response.headers.get("location")).toBe("/launch/error");
    expect(await testDb.learningSession.count()).toBe(0);
    expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
  });

  it("refuses a callback with no transaction cookie", async () => {
    const response = await callbackRoute(
      callbackRequest({ code: "auth_code", state: "some-state" }),
    );

    expect(response.headers.get("location")).toBe("/launch/error");
    expect(await testDb.user.count()).toBe(0);
  });

  it("refuses a forged transaction cookie", async () => {
    const transaction = createTransaction();
    const sealed = sealTransaction(transaction);
    const [, verifier, expiry, signature] = sealed.split(".");

    // An attacker who can set a cookie swaps in their own state but cannot
    // produce a matching signature.
    const forged = `attacker-state.${verifier}.${expiry}.${signature}`;

    const response = await callbackRoute(
      callbackRequest({ code: "auth_code", state: "attacker-state" }, forged),
    );

    expect(response.headers.get("location")).toBe("/launch/error");
    expect(await testDb.learningSession.count()).toBe(0);
  });

  it("refuses when the platform reports an error", async () => {
    const transaction = createTransaction();

    const response = await callbackRoute(
      callbackRequest(
        { error: "access_denied", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    expect(response.headers.get("location")).toBe("/launch/error");
    expect(exchangeAuthorizationCode).not.toHaveBeenCalled();
  });

  it("refuses when the code exchange fails", async () => {
    exchangeAuthorizationCode.mockResolvedValue({
      ok: false,
      reason: "EXCHANGE_FAILED",
    });

    const transaction = createTransaction();
    const response = await callbackRoute(
      callbackRequest(
        { code: "spent_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    expect(response.headers.get("location")).toBe("/launch/error");
    expect(await testDb.user.count()).toBe(0);
  });

  it("refuses when userinfo fails, creating nothing", async () => {
    fetchUserinfo.mockResolvedValue({ ok: false, reason: "EXCHANGE_FAILED" });

    const transaction = createTransaction();
    const response = await callbackRoute(
      callbackRequest(
        { code: "auth_code", state: transaction.state },
        sealTransaction(transaction),
      ),
    );

    expect(response.headers.get("location")).toBe("/launch/error");
    expect(await testDb.user.count()).toBe(0);
  });

  it("leaks no reason in the redirect URL", async () => {
    const response = await callbackRoute(
      callbackRequest({ code: "auth_code", state: "mismatched" }),
    );

    const location = response.headers.get("location") ?? "";
    expect(location).toBe("/launch/error");
    expect(location).not.toContain("reason");
    expect(location).not.toContain("?");
  });

  it("never logs the authorization code", async () => {
    const captured: string[] = [];
    const spies = (["log", "warn", "error", "info"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        captured.push(args.map(String).join(" "));
      }),
    );

    try {
      await callbackRoute(
        callbackRequest({ code: "super_secret_code", state: "mismatched" }),
      );
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }

    expect(captured.join("\n")).not.toContain("super_secret_code");
    expect(captured.join("\n")).toContain("reason=");
  });
});
