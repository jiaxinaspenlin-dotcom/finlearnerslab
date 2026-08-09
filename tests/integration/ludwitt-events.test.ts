import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { LaunchClaims } from "@/lib/ludwitt/jwt";
import {
  LudwittEventContractError,
  sendLudwittEvent,
} from "@/lib/ludwitt/client";
import { startLearningSession } from "@/lib/session/session";

import { disconnectTestDb, resetDatabase, testDb } from "../support/db";

/**
 * Event delivery and the evidence records it produces.
 *
 * `LudwittEventRecord` is what proves the integration worked for the Week 4
 * merge bar, so these tests assert on the persisted record, not just on the
 * return value.
 *
 * Every test injects an explicit `fetchImpl`. Global `fetch` throws in tests, so
 * a missed injection fails loudly rather than reaching the real platform.
 */

const APP_ID = "11111111-1111-4111-8111-111111111111";
const API_KEY = "test-api-key-not-a-real-credential";
const LEARNER = "22222222-2222-4222-8222-222222222222";
const SANDBOX = "https://sandbox.api.ludwitt.hult/v1";

/** No real backoff. */
const NO_DELAY = { retryDelaysMs: [0, 0] };

const claims: LaunchClaims = {
  sub: LEARNER,
  email: "learner@example.com",
  appId: APP_ID,
  issuedAt: Math.floor(Date.now() / 1000),
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
};

const respondWith = (status: number) =>
  vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch;

beforeEach(resetDatabase);
afterAll(disconnectTestDb);

async function newSession() {
  return startLearningSession(claims);
}

describe("sendLudwittEvent — payload correctness", () => {
  it("sends the exact documented payload to the exact endpoint", async () => {
    const session = await newSession();
    const fetchImpl = respondWith(202);

    await sendLudwittEvent(
      {
        event: "quiz_submitted",
        userId: LEARNER,
        sessionId: session.sessionId,
        metadata: { lab_id: "build-a-budget", scenario_id: "allocation", attempt: 1 },
      },
      { ...NO_DELAY, fetchImpl },
    );

    const [url, init] = vi.mocked(fetchImpl).mock.calls[0]!;

    expect(url).toBe(`${SANDBOX}/apps/${APP_ID}/events`);
    expect(JSON.parse(String(init?.body))).toEqual({
      event: "quiz_submitted",
      user_id: LEARNER,
      session_id: session.sessionId,
      metadata: { lab_id: "build-a-budget", scenario_id: "allocation", attempt: 1 },
    });
  });

  it("uses the Ludwitt user id from the JWT sub as user_id", async () => {
    const session = await newSession();
    const fetchImpl = respondWith(202);

    await sendLudwittEvent(
      { event: "lesson_started", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl },
    );

    const body = JSON.parse(
      String(vi.mocked(fetchImpl).mock.calls[0]![1]?.body),
    );

    expect(body.user_id).toBe(LEARNER);
    // Never the internal database id.
    expect(body.user_id).not.toBe(session.userId);
  });

  it("uses the current learning session UUID as session_id", async () => {
    const session = await newSession();
    const fetchImpl = respondWith(202);

    await sendLudwittEvent(
      { event: "lesson_completed", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl },
    );

    const body = JSON.parse(
      String(vi.mocked(fetchImpl).mock.calls[0]![1]?.body),
    );
    expect(body.session_id).toBe(session.sessionId);
  });

  it("omits metadata entirely when none is given", async () => {
    const session = await newSession();
    const fetchImpl = respondWith(202);

    await sendLudwittEvent(
      { event: "session_heartbeat", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl },
    );

    const body = JSON.parse(
      String(vi.mocked(fetchImpl).mock.calls[0]![1]?.body),
    );
    expect(body).not.toHaveProperty("metadata");
  });
});

describe("sendLudwittEvent — delivery records", () => {
  it("records a delivered event with its status and timestamp", async () => {
    const session = await newSession();

    const result = await sendLudwittEvent(
      { event: "quiz_submitted", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl: respondWith(202) },
    );

    expect(result.delivered).toBe(true);

    const record = await testDb.ludwittEventRecord.findUniqueOrThrow({
      where: { id: result.recordId },
    });

    expect(record.deliveryStatus).toBe("DELIVERED");
    expect(record.eventType).toBe("quiz_submitted");
    expect(record.learningSessionId).toBe(session.sessionId);
    expect(record.attemptCount).toBe(1);
    expect(record.lastHttpStatus).toBe(202);
    expect(record.deliveredAt).not.toBeNull();
  });

  it("records a 4xx as FAILED with a single attempt", async () => {
    const session = await newSession();

    const result = await sendLudwittEvent(
      { event: "lesson_started", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl: respondWith(401) },
    );

    const record = await testDb.ludwittEventRecord.findUniqueOrThrow({
      where: { id: result.recordId },
    });

    expect(record.deliveryStatus).toBe("FAILED");
    expect(record.attemptCount).toBe(1);
    expect(record.lastHttpStatus).toBe(401);
    expect(record.deliveredAt).toBeNull();
  });

  it("records a 5xx as FAILED after retrying", async () => {
    const session = await newSession();

    const result = await sendLudwittEvent(
      { event: "lesson_started", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl: respondWith(503) },
    );

    const record = await testDb.ludwittEventRecord.findUniqueOrThrow({
      where: { id: result.recordId },
    });

    expect(record.deliveryStatus).toBe("FAILED");
    expect(record.attemptCount).toBe(3);
    expect(record.lastHttpStatus).toBe(503);
  });

  it("records a network failure as FAILED with no HTTP status", async () => {
    const session = await newSession();
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const result = await sendLudwittEvent(
      { event: "session_heartbeat", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl },
    );

    const record = await testDb.ludwittEventRecord.findUniqueOrThrow({
      where: { id: result.recordId },
    });

    expect(record.deliveryStatus).toBe("FAILED");
    expect(record.attemptCount).toBe(3);
    expect(record.lastHttpStatus).toBeNull();
  });

  it("records the event even when it is never delivered", async () => {
    const session = await newSession();

    await sendLudwittEvent(
      { event: "quiz_submitted", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl: respondWith(500) },
    );

    // Evidence that the event was attempted survives the failure.
    expect(await testDb.ludwittEventRecord.count()).toBe(1);
  });

  it("stores only the metadata that was sent", async () => {
    const session = await newSession();

    const result = await sendLudwittEvent(
      {
        event: "quiz_submitted",
        userId: LEARNER,
        sessionId: session.sessionId,
        metadata: { lab_id: "cost-of-debt", scenario_id: "payoff", attempt: 2 },
      },
      { ...NO_DELAY, fetchImpl: respondWith(202) },
    );

    const record = await testDb.ludwittEventRecord.findUniqueOrThrow({
      where: { id: result.recordId },
    });

    expect(record.metadata).toEqual({
      lab_id: "cost-of-debt",
      scenario_id: "payoff",
      attempt: 2,
    });
  });
});

describe("sendLudwittEvent — records never contain secrets", () => {
  it("stores no API key, bearer header, or JWT in any record", async () => {
    const session = await newSession();

    await sendLudwittEvent(
      { event: "quiz_submitted", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl: respondWith(202) },
    );

    const records = await testDb.ludwittEventRecord.findMany();
    const serialised = JSON.stringify(records);

    expect(serialised).not.toContain(API_KEY);
    expect(serialised).not.toContain("Bearer");
    expect(serialised).not.toContain("Authorization");
    expect(serialised).not.toContain("test-jwt-secret-not-a-real-credential");
    expect(serialised).not.toMatch(/eyJ[A-Za-z0-9_-]+\./);
  });

  it("returns no credential material to the caller", async () => {
    const session = await newSession();

    const result = await sendLudwittEvent(
      { event: "lesson_started", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl: respondWith(401) },
    );

    expect(JSON.stringify(result)).not.toContain(API_KEY);
  });
});

describe("sendLudwittEvent — contract enforcement", () => {
  it.each(["lab_opened", "decision_submitted", "LESSON_STARTED", "custom_event"])(
    "refuses to send the unsupported event %j",
    async (event) => {
      const session = await newSession();
      const fetchImpl = respondWith(202);

      await expect(
        sendLudwittEvent(
          {
            event: event as never,
            userId: LEARNER,
            sessionId: session.sessionId,
          },
          { ...NO_DELAY, fetchImpl },
        ),
      ).rejects.toThrow(LudwittEventContractError);

      // Rejected before any network call and before any record is written.
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(await testDb.ludwittEventRecord.count()).toBe(0);
    },
  );

  it("refuses a non-UUID user id", async () => {
    const session = await newSession();

    await expect(
      sendLudwittEvent(
        { event: "quiz_submitted", userId: "nope", sessionId: session.sessionId },
        NO_DELAY,
      ),
    ).rejects.toThrow(LudwittEventContractError);
  });

  it("does not name learner identifiers in the contract error", async () => {
    const session = await newSession();

    let message = "";
    try {
      await sendLudwittEvent(
        { event: "quiz_submitted", userId: "nope", sessionId: session.sessionId },
        NO_DELAY,
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain("user_id");
    expect(message).not.toContain(session.sessionId);
  });
});

describe("sendLudwittEvent — a platform outage never breaks the learner", () => {
  it.each([
    ["a 500", respondWith(500)],
    ["a 401", respondWith(401)],
    [
      "a network failure",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch,
    ],
  ])("resolves rather than throwing on %s", async (_label, fetchImpl) => {
    const session = await newSession();

    const result = await sendLudwittEvent(
      { event: "quiz_submitted", userId: LEARNER, sessionId: session.sessionId },
      { ...NO_DELAY, fetchImpl },
    );

    expect(result.delivered).toBe(false);
    expect(result.recordId).toBeTruthy();
  });
});
