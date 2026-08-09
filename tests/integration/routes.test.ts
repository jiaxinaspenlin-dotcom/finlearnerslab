import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TEST_ENV } from "../setup";
import { disconnectTestDb, resetDatabase, testDb } from "../support/db";

/**
 * Route-level integration tests.
 *
 * The Ludwitt client is mocked at the module boundary so these tests can assert
 * exactly WHICH identifiers the server sends — which is the substance of "the
 * browser never supplies an authoritative user id, session id, or event name".
 */
vi.mock("@/lib/ludwitt/client", () => ({
  sendLudwittEvent: vi.fn(async () => ({
    recordId: "00000000-0000-4000-8000-000000000000",
    delivered: true,
    attemptCount: 1,
    lastHttpStatus: 202,
  })),
  LudwittEventContractError: class extends Error {},
}));

const { sendLudwittEvent } = await import("@/lib/ludwitt/client");
const { GET: launchRoute } = await import("@/app/launch/route");
const { POST: heartbeatRoute } = await import("@/app/api/session/heartbeat/route");
const { SESSION_COOKIE_NAME } = await import("@/lib/session/session");

const APP_ID = TEST_ENV.LUDWITT_APP_ID;
const SECRET = TEST_ENV.LUDWITT_JWT_SECRET;
const ORIGIN = "http://localhost:3000";
const LEARNER = "22222222-2222-4222-8222-222222222222";

async function launchToken(
  overrides: Record<string, unknown> = {},
  secret: string = SECRET,
): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return new SignJWT({
    sub: LEARNER,
    email: "learner@example.com",
    app_id: APP_ID,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
    ...overrides,
  })
    .setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode(secret));
}

const launchRequest = (token?: string) =>
  new NextRequest(
    token === undefined
      ? `${ORIGIN}/launch`
      : `${ORIGIN}/launch?token=${encodeURIComponent(token)}`,
  );

beforeEach(async () => {
  await resetDatabase();
  vi.mocked(sendLudwittEvent).mockClear();
});

afterAll(disconnectTestDb);

describe("GET /launch — a verified launch", () => {
  it("creates a session and redirects into the application", async () => {
    const response = await launchRoute(launchRequest(await launchToken()));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/labs");
    expect(await testDb.learningSession.count()).toBe(1);
  });

  it("sets an httpOnly, SameSite=Lax session cookie", async () => {
    const response = await launchRoute(launchRequest(await launchToken()));
    const setCookie = response.headers.get("set-cookie") ?? "";

    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toMatch(/SameSite=lax/i);
    expect(setCookie).toContain("Path=/");
    // NODE_ENV is "test" here, so Secure is correctly absent; production is
    // covered by the environment tests.
    expect(setCookie).not.toContain("Secure");
  });

  it("issues a cookie whose value is not a database identifier", async () => {
    const response = await launchRoute(launchRequest(await launchToken()));
    const cookieValue = response.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";

    const session = await testDb.learningSession.findFirstOrThrow();

    expect(cookieValue).not.toBe(session.id);
    expect(cookieValue).not.toBe(session.userId);
    expect(cookieValue).not.toContain(LEARNER);
    expect(cookieValue).not.toBe(session.sessionTokenHash);
  });

  it("sends no-referrer so the token cannot travel onward", async () => {
    const response = await launchRoute(launchRequest(await launchToken()));

    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it("redirects with a RELATIVE Location, so the cookie's host cannot change", async () => {
    // Regression guard. Building the redirect from `request.url` resolved
    // 127.0.0.1 to localhost, so the session cookie was set on one origin and
    // the next navigation went to another — a valid session that looked absent.
    const response = await launchRoute(launchRequest(await launchToken()));
    const location = response.headers.get("location") ?? "";

    expect(location).toBe("/labs");
    expect(location.startsWith("/")).toBe(true);
    expect(location).not.toMatch(/^https?:\/\//);
  });

  it("resolves the learner by sub", async () => {
    await launchRoute(launchRequest(await launchToken()));

    const identity = await testDb.ludwittIdentity.findUniqueOrThrow({
      where: { ludwittUserId: LEARNER },
    });
    expect(identity.email).toBe("learner@example.com");
  });

  it("resumes the same session on an immediate relaunch", async () => {
    await launchRoute(launchRequest(await launchToken()));
    await launchRoute(launchRequest(await launchToken()));

    expect(await testDb.learningSession.count()).toBe(1);
  });
});

describe("GET /launch — a refused launch", () => {
  it.each([
    ["no token", undefined],
    ["a malformed token", "not-a-jwt"],
  ])("redirects to the safe message for %s", async (_label, token) => {
    const response = await launchRoute(launchRequest(token));

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/launch/error");
  });

  it.each([
    [
      "an expired token",
      async () => launchToken({ exp: Math.floor(Date.now() / 1000) - 60 }),
    ],
    ["a wrong-secret token", async () => launchToken({}, "a-different-secret-value")],
    [
      "a token for another app",
      async () => launchToken({ app_id: "99999999-9999-4999-8999-999999999999" }),
    ],
    ["a token with no sub", async () => launchToken({ sub: undefined })],
    ["a token with a non-UUID sub", async () => launchToken({ sub: "nope" })],
  ])("refuses %s and creates no session", async (_label, makeToken) => {
    const response = await launchRoute(launchRequest(await makeToken()));

    expect(response.headers.get("location")).toBe("/launch/error");
    expect(await testDb.learningSession.count()).toBe(0);
    expect(await testDb.user.count()).toBe(0);
  });

  it("sets no session cookie", async () => {
    const response = await launchRoute(launchRequest("not-a-jwt"));

    expect(response.cookies.get(SESSION_COOKIE_NAME)).toBeUndefined();
  });

  it("leaks no reason in the redirect URL", async () => {
    const response = await launchRoute(
      launchRequest(await launchToken({}, "a-different-secret-value")),
    );
    const location = response.headers.get("location") ?? "";

    expect(location).not.toContain("reason");
    expect(location).not.toContain("signature");
    expect(location).not.toContain("?");
  });
});

describe("GET /launch — the raw token is never logged", () => {
  it.each([
    ["an invalid token", async () => launchToken({}, "a-different-secret-value")],
    ["a valid token", async () => launchToken()],
  ])("logs nothing containing %s", async (_label, makeToken) => {
    const token = await makeToken();
    const captured: string[] = [];

    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        captured.push(args.map(String).join(" "));
      }),
    );

    try {
      await launchRoute(launchRequest(token));
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }

    const output = captured.join("\n");
    expect(output).not.toContain(token);
    // Not even a fragment of the signature.
    expect(output).not.toContain(token.split(".")[2]);
    expect(output).not.toContain(SECRET);
    expect(output).not.toMatch(/eyJ[A-Za-z0-9_-]+\./);
  });
});

describe("POST /api/session/heartbeat", () => {
  async function sessionCookie(): Promise<string> {
    const response = await launchRoute(launchRequest(await launchToken()));
    return response.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  }

  function heartbeatRequest(
    token: string | undefined,
    init: { origin?: string | null; body?: unknown } = {},
  ): NextRequest {
    const headers = new Headers();
    const origin = init.origin === undefined ? ORIGIN : init.origin;
    if (origin !== null) headers.set("origin", origin);
    if (init.body !== undefined) headers.set("content-type", "application/json");

    const request = new NextRequest(`${ORIGIN}/api/session/heartbeat`, {
      method: "POST",
      headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });

    if (token) request.cookies.set(SESSION_COOKIE_NAME, token);
    return request;
  }

  it("accepts a heartbeat for a live session", async () => {
    const response = await heartbeatRoute(heartbeatRequest(await sessionCookie()));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("sends session_heartbeat with server-resolved identifiers", async () => {
    await heartbeatRoute(heartbeatRequest(await sessionCookie()));

    const session = await testDb.learningSession.findFirstOrThrow();

    expect(sendLudwittEvent).toHaveBeenCalledWith({
      event: "session_heartbeat",
      userId: LEARNER,
      sessionId: session.id,
      metadata: {},
    });
  });

  it("ignores a body attempting to spoof the event, user, or session", async () => {
    const otherSession = "44444444-4444-4444-8444-444444444444";

    await heartbeatRoute(
      heartbeatRequest(await sessionCookie(), {
        body: {
          event: "lesson_completed",
          user_id: "99999999-9999-4999-8999-999999999999",
          session_id: otherSession,
        },
      }),
    );

    const session = await testDb.learningSession.findFirstOrThrow();

    // Everything came from the cookie; nothing from the body.
    expect(sendLudwittEvent).toHaveBeenCalledWith({
      event: "session_heartbeat",
      userId: LEARNER,
      sessionId: session.id,
      metadata: {},
    });
  });

  it("refuses a request with no session cookie", async () => {
    const response = await heartbeatRoute(heartbeatRequest(undefined));

    expect(response.status).toBe(401);
    expect(sendLudwittEvent).not.toHaveBeenCalled();
  });

  it("refuses an unknown session token", async () => {
    const response = await heartbeatRoute(heartbeatRequest("a-made-up-token"));

    expect(response.status).toBe(401);
    expect(sendLudwittEvent).not.toHaveBeenCalled();
  });

  it("refuses a revoked session", async () => {
    const cookie = await sessionCookie();
    const session = await testDb.learningSession.findFirstOrThrow();
    await testDb.learningSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    const response = await heartbeatRoute(heartbeatRequest(cookie));

    expect(response.status).toBe(401);
    expect(sendLudwittEvent).not.toHaveBeenCalled();
  });

  it("refuses an expired session", async () => {
    const cookie = await sessionCookie();
    const session = await testDb.learningSession.findFirstOrThrow();
    await testDb.learningSession.update({
      where: { id: session.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await heartbeatRoute(heartbeatRequest(cookie));

    expect(response.status).toBe(401);
    expect(sendLudwittEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["a cross-site origin", "https://evil.example.com"],
    ["no origin header", null],
  ])("refuses %s", async (_label, origin) => {
    const response = await heartbeatRoute(
      heartbeatRequest(await sessionCookie(), { origin }),
    );

    expect(response.status).toBe(403);
    expect(sendLudwittEvent).not.toHaveBeenCalled();
  });

  it("records activity on the session", async () => {
    const cookie = await sessionCookie();
    const before = await testDb.learningSession.findFirstOrThrow();

    await new Promise((resolve) => setTimeout(resolve, 10));
    await heartbeatRoute(heartbeatRequest(cookie));

    const after = await testDb.learningSession.findFirstOrThrow();
    expect(after.lastActiveAt.getTime()).toBeGreaterThan(
      before.lastActiveAt.getTime(),
    );
  });

  it("returns nothing about the platform to the browser", async () => {
    const response = await heartbeatRoute(heartbeatRequest(await sessionCookie()));
    const body = JSON.stringify(await response.json());

    expect(body).not.toContain(TEST_ENV.LUDWITT_API_KEY);
    expect(body).not.toContain(APP_ID);
    expect(body).not.toContain("ludwitt.hult");
  });
});
