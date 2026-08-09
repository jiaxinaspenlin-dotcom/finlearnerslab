import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { LaunchClaims } from "@/lib/ludwitt/jwt";

import { disconnectTestDb, resetDatabase, testDb } from "../support/db";
import { seedTestContent } from "../support/seed-content";

/**
 * The learning engine, against a real database.
 *
 * The Ludwitt client is mocked at the module boundary so these tests can assert
 * exactly which events fire, how often, and with what metadata — which is the
 * substance of the Week 4 integration requirements.
 */
/** Typed with its parameter so call arguments can be inspected. */
const sendLudwittEvent = vi.fn(async (_input: LudwittEventCall) => ({
  recordId: "00000000-0000-4000-8000-000000000000",
  delivered: true,
  attemptCount: 1,
  lastHttpStatus: 202,
}));

interface LudwittEventCall {
  event: string;
  userId: string;
  sessionId: string;
  metadata?: Record<string, unknown>;
}

vi.mock("@/lib/ludwitt/client", () => ({
  sendLudwittEvent,
  LudwittEventContractError: class extends Error {},
}));

const { startLearningSession } = await import("@/lib/session/session");
const {
  LearningError,
  completeLab,
  openLab,
  saveReflection,
  submitScenario,
} = await import("@/lib/learning/service");
const { getLearnerProgress } = await import("@/lib/learning/progress");

const APP_ID = "11111111-1111-4111-8111-111111111111";
const LEARNER_A = "22222222-2222-4222-8222-222222222222";
const LEARNER_B = "33333333-3333-4333-8333-333333333333";

const BUDGET_SUBMISSION = {
  allocations: {
    housing: 115_000,
    utilities: 16_500,
    groceries: 40_000,
    transportation: 20_000,
    insurance: 14_000,
    entertainment: 8_000,
    emergency_savings: 15_000,
    debt_repayment: 10_000,
    discretionary: 5_000,
  },
};

function claims(sub: string, email: string): LaunchClaims {
  const issued = Math.floor(Date.now() / 1000);
  return { sub, email, appId: APP_ID, issuedAt: issued, expiresAt: issued + 3600 };
}

async function sessionFor(sub = LEARNER_A, email = "a@example.com") {
  const started = await startLearningSession(claims(sub, email));
  return {
    sessionId: started.sessionId,
    userId: started.userId,
    ludwittUserId: sub,
    ludwittAppId: APP_ID,
    email,
    launchedAt: new Date(),
    lastActiveAt: new Date(),
  };
}

/** Events of one type sent so far. */
const eventsOfType = (type: string) =>
  sendLudwittEvent.mock.calls
    .map(([input]) => input)
    .filter((input) => input.event === type);

beforeEach(async () => {
  await resetDatabase();
  await seedTestContent();
  sendLudwittEvent.mockClear();
});

afterAll(disconnectTestDb);

// ---------------------------------------------------------------------------

describe("openLab — starting a lab", () => {
  it("creates progress and sends lesson_started once", async () => {
    const session = await sessionFor();

    const result = await openLab(session, "build-a-budget");

    expect(result.lessonStartedSent).toBe(true);
    expect(await testDb.labProgress.count({ where: { userId: session.userId } })).toBe(1);

    const started = eventsOfType("lesson_started");
    expect(started).toHaveLength(1);
    expect(started[0]).toEqual({
      event: "lesson_started",
      userId: LEARNER_A,
      sessionId: session.sessionId,
      metadata: { lab_id: "build-a-budget" },
    });
  });

  it("records lab_opened internally every time", async () => {
    const session = await sessionFor();

    await openLab(session, "build-a-budget");
    await openLab(session, "build-a-budget");

    const opened = await testDb.internalActivity.count({
      where: { userId: session.userId, activityType: "lab_opened" },
    });
    expect(opened).toBe(2);
  });

  it("does not resend lesson_started on a refresh", async () => {
    const session = await sessionFor();

    // The delivery record is the idempotency source, so it must exist.
    await testDb.ludwittEventRecord.create({
      data: {
        learningSessionId: session.sessionId,
        eventType: "lesson_started",
        metadata: { lab_id: "build-a-budget" },
        deliveryStatus: "DELIVERED",
        attemptCount: 1,
        lastHttpStatus: 202,
      },
    });

    const result = await openLab(session, "build-a-budget");

    expect(result.lessonStartedSent).toBe(false);
    expect(eventsOfType("lesson_started")).toHaveLength(0);
  });

  it("sends lesson_started separately for a different lab in the same session", async () => {
    const session = await sessionFor();

    await openLab(session, "build-a-budget");
    await recordDelivered(session.sessionId, "lesson_started", {
      lab_id: "build-a-budget",
    });
    await openLab(session, "cost-of-debt");

    const started = eventsOfType("lesson_started");
    expect(started).toHaveLength(2);
    expect(started.map((event) => (event.metadata as { lab_id: string }).lab_id)).toEqual([
      "build-a-budget",
      "cost-of-debt",
    ]);
  });

  it("sends lesson_started again in a genuinely new session", async () => {
    const first = await sessionFor();
    await openLab(first, "build-a-budget");
    await recordDelivered(first.sessionId, "lesson_started", {
      lab_id: "build-a-budget",
    });

    // A new sitting: a new learning session for the same learner.
    const second = await startLearningSession(
      claims(LEARNER_A, "a@example.com"),
      new Date(Date.now() + 40 * 60 * 1000),
    );
    expect(second.sessionId).not.toBe(first.sessionId);

    sendLudwittEvent.mockClear();
    await openLab({ ...first, sessionId: second.sessionId }, "build-a-budget");

    expect(eventsOfType("lesson_started")).toHaveLength(1);
  });

  it("does not move startedAt when reopened", async () => {
    const session = await sessionFor();

    await openLab(session, "build-a-budget");
    const first = await testDb.labProgress.findFirstOrThrow({
      where: { userId: session.userId },
      select: { startedAt: true },
    });

    await new Promise((resolve) => setTimeout(resolve, 10));
    await openLab(session, "build-a-budget");

    const second = await testDb.labProgress.findFirstOrThrow({
      where: { userId: session.userId },
      select: { startedAt: true },
    });

    expect(second.startedAt.getTime()).toBe(first.startedAt.getTime());
  });

  it("refuses an unknown lab", async () => {
    const session = await sessionFor();
    await expect(openLab(session, "no-such-lab")).rejects.toThrow(LearningError);
  });
});

// ---------------------------------------------------------------------------

describe("submitScenario — attempts", () => {
  it("persists an attempt with the server's own evaluation", async () => {
    const session = await sessionFor();

    const outcome = await submitScenario(
      session,
      "build-a-budget",
      "monthly-allocation",
      BUDGET_SUBMISSION,
    );

    expect(outcome.attemptNumber).toBe(1);

    const attempt = await testDb.attempt.findFirstOrThrow({
      where: { userId: session.userId },
    });

    expect(attempt.attemptNumber).toBe(1);
    expect(attempt.learningSessionId).toBe(session.sessionId);

    // The stored result is the server's computation, matching what was returned.
    const stored = attempt.resultData as unknown as { summary: string };
    expect(stored.summary).toBe(outcome.result.summary);
  });

  it("increments attempt numbers across retries", async () => {
    const session = await sessionFor();

    for (let i = 1; i <= 3; i += 1) {
      const outcome = await submitScenario(
        session,
        "build-a-budget",
        "monthly-allocation",
        BUDGET_SUBMISSION,
      );
      expect(outcome.attemptNumber).toBe(i);
    }

    expect(await testDb.attempt.count({ where: { userId: session.userId } })).toBe(3);
  });

  it("numbers attempts per learner, not globally", async () => {
    const a = await sessionFor(LEARNER_A, "a@example.com");
    const b = await sessionFor(LEARNER_B, "b@example.com");

    await submitScenario(a, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);
    const outcome = await submitScenario(
      b,
      "build-a-budget",
      "monthly-allocation",
      BUDGET_SUBMISSION,
    );

    expect(outcome.attemptNumber).toBe(1);
  });

  it("ignores a client-supplied result and computes its own", async () => {
    const session = await sessionFor();

    // A forged result alongside a valid answer: the schema is strict, so this is
    // rejected outright rather than partially trusted.
    await expect(
      submitScenario(session, "build-a-budget", "monthly-allocation", {
        ...BUDGET_SUBMISSION,
        result: { headline: "Perfect budget" },
      }),
    ).rejects.toThrow(LearningError);
  });

  it("rejects an invalid response and persists nothing", async () => {
    const session = await sessionFor();

    await expect(
      submitScenario(session, "build-a-budget", "monthly-allocation", {
        allocations: { housing: -5 },
      }),
    ).rejects.toThrow(LearningError);

    expect(await testDb.attempt.count()).toBe(0);
    expect(sendLudwittEvent).not.toHaveBeenCalled();
  });

  it("refuses a scenario that does not belong to the lab", async () => {
    const session = await sessionFor();

    await expect(
      submitScenario(session, "build-a-budget", "repayment-plan", {
        monthlyPaymentCents: 20_000,
      }),
    ).rejects.toThrow(LearningError);
  });

  it("records the attempt against the CURRENT session, not an older one", async () => {
    const first = await sessionFor();

    const second = await startLearningSession(
      claims(LEARNER_A, "a@example.com"),
      new Date(Date.now() + 40 * 60 * 1000),
    );

    await submitScenario(
      { ...first, sessionId: second.sessionId },
      "build-a-budget",
      "monthly-allocation",
      BUDGET_SUBMISSION,
    );

    const attempt = await testDb.attempt.findFirstOrThrow();
    expect(attempt.learningSessionId).toBe(second.sessionId);
    expect(attempt.learningSessionId).not.toBe(first.sessionId);
  });

  it("keeps one learner's attempts invisible to another", async () => {
    const a = await sessionFor(LEARNER_A, "a@example.com");
    const b = await sessionFor(LEARNER_B, "b@example.com");

    await submitScenario(a, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);

    const progressB = await getLearnerProgress(b.userId);
    expect(progressB.totals.scenariosAttempted).toBe(0);
    expect(progressB.labs.every((lab) => lab.totalAttempts === 0)).toBe(true);
  });
});

describe("submitScenario — quiz_submitted", () => {
  it("sends quiz_submitted with only the intended metadata", async () => {
    const session = await sessionFor();

    await submitScenario(
      session,
      "build-a-budget",
      "monthly-allocation",
      BUDGET_SUBMISSION,
    );

    const submitted = eventsOfType("quiz_submitted");
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toEqual({
      event: "quiz_submitted",
      userId: LEARNER_A,
      sessionId: session.sessionId,
      metadata: {
        lab_id: "build-a-budget",
        scenario_id: "monthly-allocation",
        attempt: 1,
      },
    });
  });

  it("never sends the learner's answer or the computed result", async () => {
    const session = await sessionFor();

    await submitScenario(
      session,
      "build-a-budget",
      "monthly-allocation",
      BUDGET_SUBMISSION,
    );

    const payload = JSON.stringify(sendLudwittEvent.mock.calls);

    expect(payload).not.toContain("115000");
    expect(payload).not.toContain("allocations");
    expect(payload).not.toContain("summary");
    expect(payload).not.toContain("observations");
  });

  it("uses the Ludwitt user id, not the internal database id", async () => {
    const session = await sessionFor();

    await submitScenario(
      session,
      "build-a-budget",
      "monthly-allocation",
      BUDGET_SUBMISSION,
    );

    const [event] = eventsOfType("quiz_submitted");
    expect(event!.userId).toBe(LEARNER_A);
    expect(event!.userId).not.toBe(session.userId);
  });

  it("carries the retry count", async () => {
    const session = await sessionFor();

    await submitScenario(session, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);
    await submitScenario(session, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);

    const attempts = eventsOfType("quiz_submitted").map(
      (event) => (event.metadata as { attempt: number }).attempt,
    );
    expect(attempts).toEqual([1, 2]);
  });

  it("preserves the attempt when platform delivery fails", async () => {
    const session = await sessionFor();
    sendLudwittEvent.mockRejectedValueOnce(new Error("platform unreachable"));

    const outcome = await submitScenario(
      session,
      "build-a-budget",
      "monthly-allocation",
      BUDGET_SUBMISSION,
    );

    // The learner's work survives, and their flow is not broken.
    expect(outcome.attemptNumber).toBe(1);
    expect(await testDb.attempt.count()).toBe(1);

    const progress = await getLearnerProgress(session.userId);
    expect(progress.totals.scenariosAttempted).toBe(1);
  });
});

// ---------------------------------------------------------------------------

describe("reflections", () => {
  it("saves privately and records only that it happened", async () => {
    const session = await sessionFor();

    await saveReflection(session, "build-a-budget", "I cut entertainment to save.");

    const reflection = await testDb.reflection.findFirstOrThrow({
      where: { userId: session.userId },
    });
    expect(reflection.response).toBe("I cut entertainment to save.");

    const activity = await testDb.internalActivity.findFirstOrThrow({
      where: { userId: session.userId, activityType: "reflection_submitted" },
    });
    expect(JSON.stringify(activity.metadata)).not.toContain("entertainment");
  });

  it("replaces rather than duplicating on re-save", async () => {
    const session = await sessionFor();

    await saveReflection(session, "build-a-budget", "First thought.");
    await saveReflection(session, "build-a-budget", "Second thought.");

    const reflections = await testDb.reflection.findMany({
      where: { userId: session.userId },
    });
    expect(reflections).toHaveLength(1);
    expect(reflections[0]!.response).toBe("Second thought.");
  });

  it("is never sent to Ludwitt", async () => {
    const session = await sessionFor();

    await saveReflection(session, "build-a-budget", "A private reflection.");

    expect(JSON.stringify(sendLudwittEvent.mock.calls)).not.toContain(
      "A private reflection.",
    );
  });

  it("keeps one learner's reflection invisible to another", async () => {
    const a = await sessionFor(LEARNER_A, "a@example.com");
    const b = await sessionFor(LEARNER_B, "b@example.com");

    await saveReflection(a, "build-a-budget", "Learner A's private note.");

    const progressB = await getLearnerProgress(b.userId);
    expect(progressB.labs.every((lab) => !lab.hasReflection)).toBe(true);
    expect(JSON.stringify(progressB)).not.toContain("Learner A's private note.");
  });
});

// ---------------------------------------------------------------------------

describe("completeLab — server-enforced completion", () => {
  async function meetRequirements(session: Awaited<ReturnType<typeof sessionFor>>) {
    await submitScenario(session, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);
    await saveReflection(session, "build-a-budget", "A reflection.");
  }

  it("refuses completion with no submission", async () => {
    const session = await sessionFor();
    await openLab(session, "build-a-budget");

    await expect(completeLab(session, "build-a-budget")).rejects.toMatchObject({
      code: "REQUIREMENTS_NOT_MET",
    });
    expect(eventsOfType("lesson_completed")).toHaveLength(0);
  });

  it("refuses completion when the reflection is missing", async () => {
    const session = await sessionFor();
    await submitScenario(session, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);

    await expect(completeLab(session, "build-a-budget")).rejects.toMatchObject({
      code: "REQUIREMENTS_NOT_MET",
    });
  });

  it("refuses when only SOME required scenarios are done", async () => {
    const session = await sessionFor();

    // Lab 02 has two required scenarios.
    await submitScenario(session, "build-your-safety-net", "car-repair", {
      allocations: {
        emergency_savings: 60_000,
        checking: 20_000,
        reduce_optional_spending: 10_000,
        credit_card: 0,
      },
    });
    await saveReflection(session, "build-your-safety-net", "Reflection.");

    const error = await completeLab(session, "build-your-safety-net").catch((e) => e);
    expect(error).toBeInstanceOf(LearningError);
    expect(error.issues.join(" ")).toContain("income-reduction");
  });

  it("completes when every requirement is met", async () => {
    const session = await sessionFor();
    await meetRequirements(session);

    const result = await completeLab(session, "build-a-budget");

    expect(result.newlyCompleted).toBe(true);

    const progress = await testDb.labProgress.findFirstOrThrow({
      where: { userId: session.userId },
    });
    expect(progress.completedAt).not.toBeNull();
  });

  it("sends lesson_completed exactly once", async () => {
    const session = await sessionFor();
    await meetRequirements(session);

    await completeLab(session, "build-a-budget");

    const completed = eventsOfType("lesson_completed");
    expect(completed).toHaveLength(1);
    expect(completed[0]).toEqual({
      event: "lesson_completed",
      userId: LEARNER_A,
      sessionId: session.sessionId,
      metadata: { lab_id: "build-a-budget" },
    });
  });

  it("is idempotent — repeating it sends no further event", async () => {
    const session = await sessionFor();
    await meetRequirements(session);

    const first = await completeLab(session, "build-a-budget");
    const second = await completeLab(session, "build-a-budget");
    const third = await completeLab(session, "build-a-budget");

    expect(first.newlyCompleted).toBe(true);
    expect(second.newlyCompleted).toBe(false);
    expect(third.newlyCompleted).toBe(false);

    expect(eventsOfType("lesson_completed")).toHaveLength(1);
  });

  it("keeps completedAt stable after the first completion", async () => {
    const session = await sessionFor();
    await meetRequirements(session);

    const first = await completeLab(session, "build-a-budget");
    await new Promise((resolve) => setTimeout(resolve, 15));
    const second = await completeLab(session, "build-a-budget");

    expect(second.completedAt.getTime()).toBe(first.completedAt.getTime());
  });

  it("records lab_completed internally once", async () => {
    const session = await sessionFor();
    await meetRequirements(session);

    await completeLab(session, "build-a-budget");
    await completeLab(session, "build-a-budget");

    const count = await testDb.internalActivity.count({
      where: { userId: session.userId, activityType: "lab_completed" },
    });
    expect(count).toBe(1);
  });

  it("does not let one learner's completion affect another", async () => {
    const a = await sessionFor(LEARNER_A, "a@example.com");
    const b = await sessionFor(LEARNER_B, "b@example.com");

    await meetRequirements(a);
    await completeLab(a, "build-a-budget");

    const progressB = await getLearnerProgress(b.userId);
    expect(progressB.totals.completed).toBe(0);

    await expect(completeLab(b, "build-a-budget")).rejects.toMatchObject({
      code: "REQUIREMENTS_NOT_MET",
    });
  });
});

// ---------------------------------------------------------------------------

describe("progress", () => {
  it("reports a fresh learner as having started nothing", async () => {
    const session = await sessionFor();
    const progress = await getLearnerProgress(session.userId);

    expect(progress.totals).toMatchObject({
      available: 4,
      started: 0,
      completed: 0,
      completionPercent: 0,
      scenariosAttempted: 0,
    });
    expect(progress.labs.every((lab) => lab.status === "not_started")).toBe(true);
    expect(progress.currentLabSlug).toBe("build-a-budget");
  });

  it("counts a started lab once, however many times it is opened", async () => {
    const session = await sessionFor();

    await openLab(session, "build-a-budget");
    await openLab(session, "build-a-budget");
    await openLab(session, "build-a-budget");

    const progress = await getLearnerProgress(session.userId);
    expect(progress.totals.started).toBe(1);
  });

  it("tracks required-scenario completion per lab", async () => {
    const session = await sessionFor();

    await submitScenario(session, "build-your-safety-net", "car-repair", {
      allocations: {
        emergency_savings: 60_000,
        checking: 30_000,
        reduce_optional_spending: 0,
        credit_card: 0,
      },
    });

    const progress = await getLearnerProgress(session.userId);
    const lab = progress.labs.find((entry) => entry.slug === "build-your-safety-net")!;

    expect(lab.requiredScenariosTotal).toBe(2);
    expect(lab.requiredScenariosAttempted).toBe(1);
    expect(lab.status).toBe("in_progress");
    expect(lab.currentScenarioSlug).toBe("car-repair");
  });

  it("reports completion percentage from this learner's own labs only", async () => {
    const session = await sessionFor();

    await submitScenario(session, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);
    await saveReflection(session, "build-a-budget", "Done.");
    await completeLab(session, "build-a-budget");

    const progress = await getLearnerProgress(session.userId);

    expect(progress.totals.completed).toBe(1);
    expect(progress.totals.completionPercent).toBe(25);
  });

  it("advances the current lab as labs are finished", async () => {
    const session = await sessionFor();

    await submitScenario(session, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);
    await saveReflection(session, "build-a-budget", "Done.");
    await completeLab(session, "build-a-budget");

    const progress = await getLearnerProgress(session.userId);
    expect(progress.currentLabSlug).toBe("build-your-safety-net");
  });

  it("surfaces recent internal activity for this learner only", async () => {
    const a = await sessionFor(LEARNER_A, "a@example.com");
    const b = await sessionFor(LEARNER_B, "b@example.com");

    await openLab(a, "build-a-budget");
    await openLab(b, "cost-of-debt");

    const progressA = await getLearnerProgress(a.userId);

    expect(progressA.recentActivity.length).toBeGreaterThan(0);
    expect(
      progressA.recentActivity.every((entry) => entry.labSlug !== "cost-of-debt"),
    ).toBe(true);
  });

  it("exposes no learner email anywhere in the progress payload", async () => {
    const session = await sessionFor(LEARNER_A, "learner-a@example.com");
    await openLab(session, "build-a-budget");

    const progress = await getLearnerProgress(session.userId);

    expect(JSON.stringify(progress)).not.toContain("learner-a@example.com");
  });

  it("contains no ranking, score, or comparison", async () => {
    const session = await sessionFor();
    await openLab(session, "build-a-budget");

    const serialised = JSON.stringify(await getLearnerProgress(session.userId));

    for (const forbidden of ["rank", "leaderboard", "score", "percentile", "cohort"]) {
      expect(serialised.toLowerCase()).not.toContain(forbidden);
    }
  });
});

// ---------------------------------------------------------------------------

describe("the full learning loop", () => {
  it("fires exactly one lesson_started, one quiz_submitted per submission, and one lesson_completed", async () => {
    const session = await sessionFor();

    await openLab(session, "cost-of-debt");
    await recordDelivered(session.sessionId, "lesson_started", {
      lab_id: "cost-of-debt",
    });

    // A first attempt, then a retry.
    await submitScenario(session, "cost-of-debt", "repayment-plan", {
      monthlyPaymentCents: 8_400,
    });
    await submitScenario(session, "cost-of-debt", "repayment-plan", {
      monthlyPaymentCents: 20_000,
    });

    await saveReflection(session, "cost-of-debt", "Payment size matters more than I thought.");
    await completeLab(session, "cost-of-debt");

    expect(eventsOfType("lesson_started")).toHaveLength(1);
    expect(eventsOfType("quiz_submitted")).toHaveLength(2);
    expect(eventsOfType("lesson_completed")).toHaveLength(1);

    // Only the four supported names are ever used.
    const names = new Set(
      sendLudwittEvent.mock.calls.map(([input]) => input.event),
    );
    for (const name of names) {
      expect([
        "lesson_started",
        "lesson_completed",
        "quiz_submitted",
        "session_heartbeat",
      ]).toContain(name);
    }
  });

  it("never sends an internal analytics name to the platform", async () => {
    const session = await sessionFor();

    await openLab(session, "build-a-budget");
    await submitScenario(session, "build-a-budget", "monthly-allocation", BUDGET_SUBMISSION);
    await saveReflection(session, "build-a-budget", "A note.");
    await completeLab(session, "build-a-budget");

    const payload = JSON.stringify(sendLudwittEvent.mock.calls);

    for (const internalName of [
      "lab_opened",
      "concept_viewed",
      "scenario_opened",
      "option_selected",
      "decision_submitted",
      "feedback_viewed",
      "scenario_retried",
      "reflection_submitted",
      "lab_completed",
    ]) {
      expect(payload).not.toContain(internalName);
    }
  });
});

/** Simulates a previously delivered event, which is the idempotency source. */
async function recordDelivered(
  learningSessionId: string,
  eventType: "lesson_started" | "lesson_completed" | "quiz_submitted",
  metadata: Record<string, unknown>,
): Promise<void> {
  await testDb.ludwittEventRecord.create({
    data: {
      learningSessionId,
      eventType,
      metadata: metadata as never,
      deliveryStatus: "DELIVERED",
      attemptCount: 1,
      lastHttpStatus: 202,
    },
  });
}
