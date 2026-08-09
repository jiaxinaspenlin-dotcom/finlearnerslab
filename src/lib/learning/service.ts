import "server-only";

import {
  getPublishedLab,
  getScenario,
  requiredScenarioSlugs,
} from "@/content/labs";
import type { ScenarioResult } from "@/content/types";
import { prisma } from "@/lib/db";
import { sendLudwittEvent } from "@/lib/ludwitt/client";
import type { ResolvedSession } from "@/lib/session/session";

import { recordInternalActivity } from "./activity";

/**
 * The learning engine.
 *
 * Every function here takes a `ResolvedSession` — an identity the server produced
 * from the session cookie. Nothing accepts a learner id, a session id, an app id,
 * or an event name from the caller, so a browser cannot assert who it is or what
 * happened.
 *
 * The ordering rule that runs through all of it: the DOMAIN WRITE COMMITS FIRST,
 * then platform delivery is attempted. A Ludwitt outage must never lose a
 * learner's work, roll back their progress, or fail their request.
 */

export type LearningErrorCode =
  | "LAB_NOT_FOUND"
  | "SCENARIO_NOT_FOUND"
  | "CONTENT_NOT_SEEDED"
  | "INVALID_RESPONSE"
  | "REQUIREMENTS_NOT_MET";

export class LearningError extends Error {
  readonly code: LearningErrorCode;
  /** Safe to show a learner: field paths and reasons, never submitted values. */
  readonly issues: readonly string[];

  constructor(code: LearningErrorCode, message: string, issues: readonly string[] = []) {
    super(message);
    this.name = "LearningError";
    this.code = code;
    this.issues = issues;
  }
}

/** Ludwitt delivery is best-effort by design; never let it break the learner. */
async function deliverQuietly(
  input: Parameters<typeof sendLudwittEvent>[0],
): Promise<void> {
  try {
    await sendLudwittEvent(input);
  } catch (error) {
    // The failure is already recorded in LudwittEventRecord by the client. Log a
    // shape, never a payload.
    console.warn(
      `[learning] event dispatch raised ${error instanceof Error ? error.name : "an error"} for ${input.event}`,
    );
  }
}

async function labRowOrThrow(labSlug: string) {
  const lab = getPublishedLab(labSlug);
  if (!lab) {
    throw new LearningError("LAB_NOT_FOUND", `No published lab "${labSlug}"`);
  }

  const row = await prisma.lab.findUnique({
    where: { slug: labSlug },
    select: { id: true, slug: true },
  });

  if (!row) {
    throw new LearningError(
      "CONTENT_NOT_SEEDED",
      `Lab "${labSlug}" is authored but not seeded. Run \`npm run db:seed\`.`,
    );
  }

  return { lab, row };
}

// ---------------------------------------------------------------------------
// Opening a lab
// ---------------------------------------------------------------------------

export interface OpenLabResult {
  readonly labSlug: string;
  readonly startedAt: Date;
  /** True only on the first genuine open of this lab in this session. */
  readonly lessonStartedSent: boolean;
}

/**
 * Records that a learner genuinely began a lab.
 *
 * ## The `lesson_started` idempotency rule
 *
 * `lesson_started` is sent AT MOST ONCE PER (learning session, lab). The check is
 * the delivery-record table itself: if a `lesson_started` record already exists
 * for this session with this `lab_id`, no new event is sent.
 *
 * Session-scoped rather than lifetime-scoped on purpose. A learner returning to
 * the same lab in a genuinely new sitting has started a new lesson, and the
 * platform should see that; a page refresh, a back-navigation, or a second tab
 * within one sitting has not, and would otherwise spam the platform.
 *
 * `LabProgress.startedAt` is set once and never moved, so the learner's own
 * record of when they began stays true across sessions.
 */
export async function openLab(
  session: ResolvedSession,
  labSlug: string,
): Promise<OpenLabResult> {
  const { row } = await labRowOrThrow(labSlug);

  const progress = await prisma.labProgress.upsert({
    where: { userId_labId: { userId: session.userId, labId: row.id } },
    create: { userId: session.userId, labId: row.id },
    // Deliberately empty: re-opening must not move `startedAt`.
    update: {},
    select: { startedAt: true },
  });

  await recordInternalActivity({
    userId: session.userId,
    learningSessionId: session.sessionId,
    activityType: "lab_opened",
    metadata: { lab_id: labSlug },
  });

  const alreadyStarted = await prisma.ludwittEventRecord.findFirst({
    where: {
      learningSessionId: session.sessionId,
      eventType: "lesson_started",
      metadata: { path: ["lab_id"], equals: labSlug },
    },
    select: { id: true },
  });

  if (!alreadyStarted) {
    await deliverQuietly({
      event: "lesson_started",
      userId: session.ludwittUserId,
      sessionId: session.sessionId,
      metadata: { lab_id: labSlug },
    });
  }

  return {
    labSlug,
    startedAt: progress.startedAt,
    lessonStartedSent: !alreadyStarted,
  };
}

// ---------------------------------------------------------------------------
// Submitting a scenario
// ---------------------------------------------------------------------------

export interface SubmitScenarioResult {
  readonly labSlug: string;
  readonly scenarioSlug: string;
  readonly attemptNumber: number;
  readonly result: ScenarioResult;
}

/**
 * Validates, evaluates, and records one scenario submission.
 *
 * The learner's response is validated against the scenario's authored schema and
 * evaluated by a pure function on the server. `resultData` is therefore always
 * the server's own computation — a client cannot submit a result, only an answer.
 */
export async function submitScenario(
  session: ResolvedSession,
  labSlug: string,
  scenarioSlug: string,
  rawResponse: unknown,
): Promise<SubmitScenarioResult> {
  const found = getScenario(labSlug, scenarioSlug);
  if (!found) {
    throw new LearningError(
      "SCENARIO_NOT_FOUND",
      `No scenario "${scenarioSlug}" in lab "${labSlug}"`,
    );
  }

  const evaluation = found.scenario.evaluateRaw(rawResponse);
  if (!evaluation.ok) {
    throw new LearningError(
      "INVALID_RESPONSE",
      "That submission does not match what this scenario expects.",
      evaluation.issues,
    );
  }

  const { row: labRow } = await labRowOrThrow(labSlug);

  const scenarioRow = await prisma.scenario.findUnique({
    where: { labId_slug: { labId: labRow.id, slug: scenarioSlug } },
    select: { id: true },
  });

  if (!scenarioRow) {
    throw new LearningError(
      "CONTENT_NOT_SEEDED",
      `Scenario "${scenarioSlug}" is authored but not seeded. Run \`npm run db:seed\`.`,
    );
  }

  const attemptNumber = await persistAttempt({
    userId: session.userId,
    learningSessionId: session.sessionId,
    labId: labRow.id,
    scenarioId: scenarioRow.id,
    responseData: rawResponse,
    resultData: evaluation.result,
  });

  await recordInternalActivity({
    userId: session.userId,
    learningSessionId: session.sessionId,
    activityType: attemptNumber > 1 ? "scenario_retried" : "decision_submitted",
    metadata: { lab_id: labSlug, scenario_id: scenarioSlug, attempt: attemptNumber },
  });

  // The attempt is committed. Delivery happens after, and cannot undo it.
  //
  // This is the merge bar's qualifying non-heartbeat event: every lab has at
  // least one required scenario, so completing any lab guarantees one of these.
  await deliverQuietly({
    event: "quiz_submitted",
    userId: session.ludwittUserId,
    sessionId: session.sessionId,
    metadata: {
      lab_id: labSlug,
      scenario_id: scenarioSlug,
      attempt: attemptNumber,
    },
  });

  return {
    labSlug,
    scenarioSlug,
    attemptNumber,
    result: evaluation.result,
  };
}

/**
 * Writes the attempt and advances the learner's current scenario atomically.
 *
 * Attempt numbers are per (learner, scenario) and are guarded by a unique
 * constraint. Two submissions racing would otherwise both compute the same next
 * number, so a constraint violation is retried rather than surfaced — the
 * database is the arbiter of what the next number is.
 */
async function persistAttempt(input: {
  userId: string;
  learningSessionId: string;
  labId: string;
  scenarioId: string;
  responseData: unknown;
  resultData: ScenarioResult;
}): Promise<number> {
  const MAX_ATTEMPTS = 5;

  for (let retry = 0; retry < MAX_ATTEMPTS; retry += 1) {
    const previous = await prisma.attempt.count({
      where: { userId: input.userId, scenarioId: input.scenarioId },
    });
    const attemptNumber = previous + 1;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.attempt.create({
          data: {
            userId: input.userId,
            learningSessionId: input.learningSessionId,
            scenarioId: input.scenarioId,
            attemptNumber,
            responseData: input.responseData as never,
            resultData: input.resultData as never,
          },
        });

        await tx.labProgress.upsert({
          where: { userId_labId: { userId: input.userId, labId: input.labId } },
          create: {
            userId: input.userId,
            labId: input.labId,
            currentScenarioId: input.scenarioId,
          },
          update: { currentScenarioId: input.scenarioId },
        });
      });

      return attemptNumber;
    } catch (error) {
      if (isUniqueViolation(error) && retry < MAX_ATTEMPTS - 1) {
        continue;
      }
      throw error;
    }
  }

  // Unreachable: the loop either returns or rethrows.
  throw new Error("Could not allocate an attempt number");
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

// ---------------------------------------------------------------------------
// Reflection
// ---------------------------------------------------------------------------

/**
 * Saves a learner's reflection.
 *
 * Reflection text is PRIVATE. It is stored against the learner, never shown to
 * anyone else, and never sent to Ludwitt — the internal activity record notes
 * only that a reflection happened, and for which lab.
 */
export async function saveReflection(
  session: ResolvedSession,
  labSlug: string,
  response: string,
): Promise<{ savedAt: Date }> {
  const { row } = await labRowOrThrow(labSlug);

  const reflection = await prisma.reflection.upsert({
    where: { userId_labId: { userId: session.userId, labId: row.id } },
    create: { userId: session.userId, labId: row.id, response },
    update: { response },
    select: { updatedAt: true },
  });

  await recordInternalActivity({
    userId: session.userId,
    learningSessionId: session.sessionId,
    activityType: "reflection_submitted",
    // The lab, never the text.
    metadata: { lab_id: labSlug },
  });

  return { savedAt: reflection.updatedAt };
}

// ---------------------------------------------------------------------------
// Completion
// ---------------------------------------------------------------------------

export interface CompleteLabResult {
  readonly labSlug: string;
  readonly completedAt: Date;
  /** False when the lab was already complete — no duplicate event was sent. */
  readonly newlyCompleted: boolean;
}

/**
 * Completes a lab, if and only if the server's own requirements are satisfied.
 *
 * A client-supplied "completed" flag is not accepted anywhere: completion is
 * derived from persisted attempts and reflections. Requirements are:
 *
 *   1. every REQUIRED scenario has at least one attempt by this learner, and
 *   2. a reflection exists, when the lab requires one.
 *
 * Completion is idempotent. The write is a conditional `updateMany` guarded on
 * `completedAt: null`, so concurrent requests cannot both win — and only the one
 * that actually set the timestamp sends `lesson_completed`.
 */
export async function completeLab(
  session: ResolvedSession,
  labSlug: string,
): Promise<CompleteLabResult> {
  const { lab, row } = await labRowOrThrow(labSlug);

  const requiredSlugs = requiredScenarioSlugs(lab);

  const requiredRows = await prisma.scenario.findMany({
    where: { labId: row.id, slug: { in: [...requiredSlugs] } },
    select: { id: true, slug: true },
  });

  const attempted = await prisma.attempt.findMany({
    where: {
      userId: session.userId,
      scenarioId: { in: requiredRows.map((scenario) => scenario.id) },
    },
    distinct: ["scenarioId"],
    select: { scenarioId: true },
  });

  const attemptedIds = new Set(attempted.map((attempt) => attempt.scenarioId));
  const missing = requiredRows
    .filter((scenario) => !attemptedIds.has(scenario.id))
    .map((scenario) => scenario.slug);

  if (missing.length > 0) {
    throw new LearningError(
      "REQUIREMENTS_NOT_MET",
      "This lab still has scenarios to work through.",
      missing.map((slug) => `scenario "${slug}" has no submission yet`),
    );
  }

  if (lab.requiresReflection) {
    const reflection = await prisma.reflection.findUnique({
      where: { userId_labId: { userId: session.userId, labId: row.id } },
      select: { id: true },
    });

    if (!reflection) {
      throw new LearningError(
        "REQUIREMENTS_NOT_MET",
        "This lab still needs your reflection.",
        ["reflection has not been saved yet"],
      );
    }
  }

  const now = new Date();

  // Conditional update: only the request that flips null → timestamp proceeds.
  const claimed = await prisma.labProgress.updateMany({
    where: { userId: session.userId, labId: row.id, completedAt: null },
    data: { completedAt: now },
  });

  if (claimed.count === 0) {
    const existing = await prisma.labProgress.findUnique({
      where: { userId_labId: { userId: session.userId, labId: row.id } },
      select: { completedAt: true },
    });

    if (existing?.completedAt) {
      // Already complete. `completedAt` is stable and no event is re-sent.
      return {
        labSlug,
        completedAt: existing.completedAt,
        newlyCompleted: false,
      };
    }

    throw new LearningError(
      "REQUIREMENTS_NOT_MET",
      "This lab has not been started.",
      ["no progress record exists for this lab"],
    );
  }

  await recordInternalActivity({
    userId: session.userId,
    learningSessionId: session.sessionId,
    activityType: "lab_completed",
    metadata: { lab_id: labSlug },
  });

  await deliverQuietly({
    event: "lesson_completed",
    userId: session.ludwittUserId,
    sessionId: session.sessionId,
    metadata: { lab_id: labSlug },
  });

  return { labSlug, completedAt: now, newlyCompleted: true };
}
