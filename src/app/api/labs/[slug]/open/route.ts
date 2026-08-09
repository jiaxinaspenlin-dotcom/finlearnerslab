import { NextResponse, type NextRequest } from "next/server";

import {
  guardMutation,
  learningErrorResponse,
  markActive,
} from "@/lib/http/route-helpers";
import { openLab } from "@/lib/learning/service";

/**
 * Records that a learner genuinely began a lab.
 *
 * Sends `lesson_started` at most once per (learning session, lab) — see
 * `openLab` for the rule and why it is session-scoped rather than lifetime-scoped.
 */
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  const { slug } = await context.params;

  try {
    const result = await openLab(guard.session, slug);
    await markActive(guard.session);

    // Nothing about the platform, the app id, or delivery status is returned.
    return NextResponse.json({
      labSlug: result.labSlug,
      startedAt: result.startedAt.toISOString(),
    });
  } catch (error) {
    return learningErrorResponse(error);
  }
}
