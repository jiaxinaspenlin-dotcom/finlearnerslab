import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";

import { guardMutation } from "@/lib/http/route-helpers";
import { recordInternalActivity } from "@/lib/learning/activity";

/**
 * Finance Brain exploration analytics.
 *
 * INTERNAL ONLY. These names never reach Ludwitt — the platform accepts exactly
 * four event names, and browsing a concept map is not one of them.
 *
 * The learner and session are resolved from the cookie; the body may name only
 * which internal activity occurred and which concept, both from closed sets.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  activity: z.enum(["finance_brain_opened", "concept_opened", "relationship_viewed"]),
  conceptId: z
    .string()
    .regex(/^[a-z0-9-]{2,40}$/, { error: "is not a concept id" })
    .optional(),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    raw = {};
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Unsupported activity" }, { status: 400 });
  }

  await recordInternalActivity({
    userId: guard.session.userId,
    learningSessionId: guard.session.sessionId,
    activityType: parsed.data.activity,
    ...(parsed.data.conceptId
      ? { metadata: { concept_id: parsed.data.conceptId } }
      : {}),
  });

  return NextResponse.json({ ok: true });
}
