import { afterAll, beforeEach, describe, expect, it } from "vitest";

import type { LaunchClaims } from "@/lib/ludwitt/jwt";
import {
  SESSION_RESUME_WINDOW_MS,
  SESSION_TTL_MS,
  resolveSessionFromToken,
  revokeSession,
  startLearningSession,
  touchSession,
} from "@/lib/session/session";
import { hashSessionToken } from "@/lib/session/token";

import { disconnectTestDb, resetDatabase, testDb } from "../support/db";

/**
 * Learning-session lifecycle, against a real database.
 *
 * Session resume, revocation, and expiry are database behaviours — mocking
 * Prisma here would only test the mock. The Ludwitt platform is still never
 * contacted; nothing in this file makes an HTTP request.
 */

const APP_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_APP_ID = "99999999-9999-4999-8999-999999999999";
const LEARNER_A = "22222222-2222-4222-8222-222222222222";
const LEARNER_B = "33333333-3333-4333-8333-333333333333";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function claims(overrides: Partial<LaunchClaims> = {}): LaunchClaims {
  const issued = Math.floor(Date.now() / 1000);
  return {
    sub: LEARNER_A,
    email: "learner-a@example.com",
    appId: APP_ID,
    issuedAt: issued,
    expiresAt: issued + 3600,
    ...overrides,
  };
}

beforeEach(resetDatabase);
afterAll(disconnectTestDb);

describe("startLearningSession — creating a session", () => {
  it("creates a learner, an identity, and a session", async () => {
    const session = await startLearningSession(claims());

    expect(session.resumed).toBe(false);
    expect(session.sessionId).toMatch(UUID_PATTERN);

    const identity = await testDb.ludwittIdentity.findUnique({
      where: { ludwittUserId: LEARNER_A },
    });

    expect(identity).not.toBeNull();
    expect(identity?.email).toBe("learner-a@example.com");
    expect(identity?.userId).toBe(session.userId);
  });

  it("stores the Ludwitt user id, app id, and timestamps", async () => {
    const before = Date.now();
    const session = await startLearningSession(claims());

    const row = await testDb.learningSession.findUniqueOrThrow({
      where: { id: session.sessionId },
    });

    expect(row.ludwittUserId).toBe(LEARNER_A);
    expect(row.ludwittAppId).toBe(APP_ID);
    expect(row.launchedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(row.lastActiveAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(row.revokedAt).toBeNull();
  });

  it("sets an expiry matching the configured session lifetime", async () => {
    const now = new Date();
    const session = await startLearningSession(claims(), now);

    expect(session.expiresAt.getTime() - now.getTime()).toBe(SESSION_TTL_MS);
  });

  it("identifies the learner by sub, not by email", async () => {
    const first = await startLearningSession(
      claims({ email: "original@example.com" }),
    );

    // Same `sub`, different email — the platform changed their address.
    const second = await startLearningSession(
      claims({ email: "changed@example.com" }),
      new Date(Date.now() + SESSION_RESUME_WINDOW_MS + 1000),
    );

    expect(second.userId).toBe(first.userId);
    expect(await testDb.user.count()).toBe(1);

    const identity = await testDb.ludwittIdentity.findUniqueOrThrow({
      where: { ludwittUserId: LEARNER_A },
    });
    expect(identity.email).toBe("changed@example.com");
  });

  it("treats a different sub as a different learner even with the same email", async () => {
    await startLearningSession(claims({ sub: LEARNER_A, email: "same@example.com" }));
    await startLearningSession(claims({ sub: LEARNER_B, email: "same@example.com" }));

    expect(await testDb.user.count()).toBe(2);
  });
});

describe("startLearningSession — the 30-minute resume window", () => {
  it("resumes the same session on a relaunch within the window", async () => {
    const first = await startLearningSession(claims());

    const later = new Date(Date.now() + 29 * 60 * 1000);
    const second = await startLearningSession(claims(), later);

    expect(second.resumed).toBe(true);
    expect(second.sessionId).toBe(first.sessionId);
    expect(await testDb.learningSession.count()).toBe(1);
  });

  it("resumes right up to the window boundary", async () => {
    const start = new Date();
    const first = await startLearningSession(claims(), start);

    const atBoundary = new Date(start.getTime() + SESSION_RESUME_WINDOW_MS);
    const second = await startLearningSession(claims(), atBoundary);

    expect(second.sessionId).toBe(first.sessionId);
    expect(second.resumed).toBe(true);
  });

  it("creates a new session once the window has passed", async () => {
    const start = new Date();
    const first = await startLearningSession(claims(), start);

    const afterWindow = new Date(
      start.getTime() + SESSION_RESUME_WINDOW_MS + 1000,
    );
    const second = await startLearningSession(claims(), afterWindow);

    expect(second.resumed).toBe(false);
    expect(second.sessionId).not.toBe(first.sessionId);
    expect(await testDb.learningSession.count()).toBe(2);
  });

  it("rotates the cookie token when resuming", async () => {
    const first = await startLearningSession(claims());
    const second = await startLearningSession(
      claims(),
      new Date(Date.now() + 60_000),
    );

    expect(second.token).not.toBe(first.token);

    // The old token must no longer resolve — only the newest hash is stored.
    expect(await resolveSessionFromToken(first.token)).toBeNull();
    expect(await resolveSessionFromToken(second.token)).not.toBeNull();
  });

  it("does not resume a session belonging to a different app", async () => {
    const first = await startLearningSession(claims());
    const second = await startLearningSession(
      claims({ appId: OTHER_APP_ID }),
      new Date(Date.now() + 60_000),
    );

    expect(second.sessionId).not.toBe(first.sessionId);
    expect(second.resumed).toBe(false);
  });

  it("does not resume another learner's session", async () => {
    const a = await startLearningSession(claims({ sub: LEARNER_A }));
    const b = await startLearningSession(
      claims({ sub: LEARNER_B, email: "learner-b@example.com" }),
      new Date(Date.now() + 60_000),
    );

    expect(b.sessionId).not.toBe(a.sessionId);
    expect(b.resumed).toBe(false);
  });

  it("does not resume a revoked session", async () => {
    const first = await startLearningSession(claims());
    await revokeSession(first.sessionId);

    const second = await startLearningSession(
      claims(),
      new Date(Date.now() + 60_000),
    );

    expect(second.resumed).toBe(false);
    expect(second.sessionId).not.toBe(first.sessionId);
  });

  it("does not resume a completed session", async () => {
    const first = await startLearningSession(claims());
    await testDb.learningSession.update({
      where: { id: first.sessionId },
      data: { completedAt: new Date() },
    });

    const second = await startLearningSession(
      claims(),
      new Date(Date.now() + 60_000),
    );

    expect(second.resumed).toBe(false);
  });

  it("keeps a session inside the window when activity continues", async () => {
    const start = new Date();
    const first = await startLearningSession(claims(), start);

    // Activity 25 minutes in, then a relaunch 45 minutes in: without the touch
    // this would fall outside the window, with it the session is still live.
    const active = new Date(start.getTime() + 25 * 60 * 1000);
    await touchSession(first.sessionId, active);

    const relaunch = new Date(start.getTime() + 45 * 60 * 1000);
    const second = await startLearningSession(claims(), relaunch);

    expect(second.sessionId).toBe(first.sessionId);
    expect(second.resumed).toBe(true);
  });
});

describe("resolveSessionFromToken", () => {
  it("resolves a live session from its raw token", async () => {
    const started = await startLearningSession(claims());
    const resolved = await resolveSessionFromToken(started.token);

    expect(resolved).not.toBeNull();
    expect(resolved?.sessionId).toBe(started.sessionId);
    expect(resolved?.ludwittUserId).toBe(LEARNER_A);
    expect(resolved?.ludwittAppId).toBe(APP_ID);
    expect(resolved?.email).toBe("learner-a@example.com");
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty", ""],
    ["an unknown token", "not-a-real-session-token"],
  ])("returns null for %s", async (_label, token) => {
    expect(await resolveSessionFromToken(token)).toBeNull();
  });

  it("returns null for a revoked session", async () => {
    const started = await startLearningSession(claims());
    await revokeSession(started.sessionId);

    expect(await resolveSessionFromToken(started.token)).toBeNull();
  });

  it("returns null for an expired session", async () => {
    const started = await startLearningSession(claims());

    const afterExpiry = new Date(Date.now() + SESSION_TTL_MS + 1000);
    expect(await resolveSessionFromToken(started.token, afterExpiry)).toBeNull();
  });

  it("returns null for a session bound to a different Ludwitt app", async () => {
    const started = await startLearningSession(claims({ appId: OTHER_APP_ID }));

    // The deployment is configured for APP_ID, so this session is not usable.
    expect(await resolveSessionFromToken(started.token)).toBeNull();
  });

  it("does not resolve one learner's token to another learner's session", async () => {
    const a = await startLearningSession(claims({ sub: LEARNER_A }));
    const b = await startLearningSession(
      claims({ sub: LEARNER_B, email: "learner-b@example.com" }),
    );

    const resolvedA = await resolveSessionFromToken(a.token);
    const resolvedB = await resolveSessionFromToken(b.token);

    expect(resolvedA?.sessionId).toBe(a.sessionId);
    expect(resolvedB?.sessionId).toBe(b.sessionId);
    expect(resolvedA?.ludwittUserId).toBe(LEARNER_A);
    expect(resolvedB?.ludwittUserId).toBe(LEARNER_B);
    expect(resolvedA?.sessionId).not.toBe(resolvedB?.sessionId);
  });
});

describe("the session cookie is opaque", () => {
  it("stores only the SHA-256 hash of the token, never the token", async () => {
    const started = await startLearningSession(claims());

    const row = await testDb.learningSession.findUniqueOrThrow({
      where: { id: started.sessionId },
    });

    expect(row.sessionTokenHash).toBe(hashSessionToken(started.token));
    expect(row.sessionTokenHash).not.toBe(started.token);
    expect(row.sessionTokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("encodes no database identifier, learner id, or app id in the token", async () => {
    const started = await startLearningSession(claims());

    expect(started.token).not.toContain(started.sessionId);
    expect(started.token).not.toContain(started.userId);
    expect(started.token).not.toContain(LEARNER_A);
    expect(started.token).not.toContain(APP_ID);
  });

  it("issues a distinct token per session", async () => {
    const a = await startLearningSession(claims({ sub: LEARNER_A }));
    const b = await startLearningSession(
      claims({ sub: LEARNER_B, email: "learner-b@example.com" }),
    );

    expect(a.token).not.toBe(b.token);
  });

  it("never persists a raw launch JWT anywhere on the session row", async () => {
    const started = await startLearningSession(claims());
    const row = await testDb.learningSession.findUniqueOrThrow({
      where: { id: started.sessionId },
    });

    // A JWT is recognisable by its dotted three-segment structure.
    expect(JSON.stringify(row)).not.toMatch(/eyJ[A-Za-z0-9_-]+\./);
  });
});
