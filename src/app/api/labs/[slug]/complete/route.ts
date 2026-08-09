import { NextResponse, type NextRequest } from "next/server";

import {
  guardMutation,
  learningErrorResponse,
  markActive,
} from "@/lib/http/route-helpers";
import { completeLab } from "@/lib/learning/service";

/**
 * Completes a lab.
 *
 * There is no request body: a client-supplied `completed` flag is not accepted
 * anywhere. Completion is derived on the server from persisted attempts and
 * reflections, and is idempotent — repeating it does not resend
 * `lesson_completed` and does not move `completedAt`.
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
    const result = await completeLab(guard.session, slug);
    await markActive(guard.session);

    return NextResponse.json({
      labSlug: result.labSlug,
      completedAt: result.completedAt.toISOString(),
      newlyCompleted: result.newlyCompleted,
    });
  } catch (error) {
    return learningErrorResponse(error);
  }
}
