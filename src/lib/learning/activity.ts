import "server-only";

import { prisma } from "@/lib/db";

/**
 * FinLearnersLab-internal analytics.
 *
 * These are NOT Ludwitt events and are never sent to the platform — the Learning
 * Events API accepts exactly four names, and FinLearnersLab does not invent more. This
 * table is where the richer picture of how a learner moved through a lab lives.
 *
 * Metadata is kept deliberately thin: identifiers that name WHAT was interacted
 * with, never WHAT WAS ANSWERED. A learner's allocations, payment choices, and
 * reflection text stay in `Attempt` and `Reflection`, scoped to them.
 */

export const INTERNAL_ACTIVITIES = [
  "lab_opened",
  "concept_viewed",
  "scenario_opened",
  "option_selected",
  "decision_submitted",
  "feedback_viewed",
  "scenario_retried",
  "reflection_submitted",
  "lab_completed",
  // Finance Brain. Supplemental exploration — internal analytics only, never
  // sent to Ludwitt, which accepts exactly four event names.
  "finance_brain_opened",
  "concept_opened",
  "relationship_viewed",
] as const;

export type InternalActivityType = (typeof INTERNAL_ACTIVITIES)[number];

/**
 * The only fields an internal activity record may carry.
 *
 * Typed as a closed shape rather than an open bag so that adding a learner's
 * answer to a log line requires changing this type — which is a conversation, not
 * an accident.
 */
export interface InternalActivityMetadata {
  readonly lab_id?: string;
  readonly scenario_id?: string;
  readonly attempt?: number;
  /** Finance Brain: which concept was opened. A slug, never learner text. */
  readonly concept_id?: string;
}

export async function recordInternalActivity(input: {
  readonly userId: string;
  readonly learningSessionId: string | null;
  readonly activityType: InternalActivityType;
  readonly metadata?: InternalActivityMetadata;
}): Promise<void> {
  await prisma.internalActivity.create({
    data: {
      userId: input.userId,
      learningSessionId: input.learningSessionId,
      activityType: input.activityType,
      metadata: (input.metadata ?? {}) as never,
    },
  });
}
