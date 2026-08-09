import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { LaunchClaims } from "@/lib/ludwitt/jwt";

import { TEST_ENV } from "../setup";
import { disconnectTestDb, resetDatabase, testDb } from "../support/db";
import { seedTestContent } from "../support/seed-content";

/**
 * The platform's real identifier format, end to end.
 *
 * Ludwitt issues prefixed opaque ids (`le_341a97f778fba1030b0466`), not UUIDs.
 * This exercises one all the way through — launch claims, learner resolution,
 * database columns, and the event payload — because a `uuid` column would have
 * refused it at insert time, long after validation appeared to pass.
 */
const sendLudwittEvent = vi.fn(async (_input: unknown) => ({
  recordId: "00000000-0000-4000-8000-000000000000",
  delivered: true,
  attemptCount: 1,
  lastHttpStatus: 202,
}));

vi.mock("@/lib/ludwitt/client", () => ({
  sendLudwittEvent,
  LudwittEventContractError: class extends Error {},
}));

const { startLearningSession, resolveSessionFromToken } = await import(
  "@/lib/session/session"
);
const { submitScenario } = await import("@/lib/learning/service");

/** The shapes the platform actually issues. */
const PLATFORM_APP_ID = "le_341a97f778fba1030b0466";
const PLATFORM_LEARNER_ID = "lu_88b21ce4419fa2740c1755";

const claims: LaunchClaims = {
  sub: PLATFORM_LEARNER_ID,
  email: "learner@example.com",
  appId: PLATFORM_APP_ID,
  issuedAt: Math.floor(Date.now() / 1000),
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
};

beforeEach(async () => {
  await resetDatabase();
  await seedTestContent();
  sendLudwittEvent.mockClear();
});

afterAll(disconnectTestDb);

describe("non-UUID platform identifiers", () => {
  it("stores a prefixed learner id and app id in the database", async () => {
    const started = await startLearningSession(claims);

    const identity = await testDb.ludwittIdentity.findUniqueOrThrow({
      where: { ludwittUserId: PLATFORM_LEARNER_ID },
    });
    expect(identity.ludwittUserId).toBe(PLATFORM_LEARNER_ID);

    const session = await testDb.learningSession.findUniqueOrThrow({
      where: { id: started.sessionId },
    });
    expect(session.ludwittUserId).toBe(PLATFORM_LEARNER_ID);
    expect(session.ludwittAppId).toBe(PLATFORM_APP_ID);
  });

  it("still issues a real UUID for its own session id", async () => {
    const started = await startLearningSession(claims);

    // FinLearnersLab's own identifiers are unchanged — only the platform's are text.
    expect(started.sessionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("resolves a session for a prefixed learner id", async () => {
    // The app id must match what this deployment is configured with —
    // `resolveSessionFromToken` refuses a session minted against a different app,
    // and `env` is validated once at module load so it cannot be stubbed here.
    // The learner id is the prefixed one, which is what the schema change enabled.
    const started = await startLearningSession({
      ...claims,
      appId: TEST_ENV.LUDWITT_APP_ID,
    });

    const resolved = await resolveSessionFromToken(started.token);

    expect(resolved?.ludwittUserId).toBe(PLATFORM_LEARNER_ID);
    expect(resolved?.ludwittAppId).toBe(TEST_ENV.LUDWITT_APP_ID);
  });

  it("refuses a session minted against a different app id", async () => {
    const started = await startLearningSession(claims); // PLATFORM_APP_ID
    expect(await resolveSessionFromToken(started.token)).toBeNull();
  });

  it("sends the prefixed learner id as user_id, and a UUID session_id", async () => {
    const started = await startLearningSession({
      ...claims,
      appId: TEST_ENV.LUDWITT_APP_ID,
    });

    await submitScenario(
      {
        sessionId: started.sessionId,
        userId: started.userId,
        ludwittUserId: PLATFORM_LEARNER_ID,
        ludwittAppId: TEST_ENV.LUDWITT_APP_ID,
        email: "learner@example.com",
        launchedAt: new Date(),
        lastActiveAt: new Date(),
      },
      "cost-of-debt",
      "repayment-plan",
      { monthlyPaymentCents: 20_000 },
    );

    expect(sendLudwittEvent).toHaveBeenCalledWith({
      event: "quiz_submitted",
      userId: PLATFORM_LEARNER_ID,
      sessionId: started.sessionId,
      metadata: {
        lab_id: "cost-of-debt",
        scenario_id: "repayment-plan",
        attempt: 1,
      },
    });
  });
});
