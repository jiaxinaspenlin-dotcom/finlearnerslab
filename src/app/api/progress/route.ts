import { NextResponse, type NextRequest } from "next/server";

import { guardRead, learningErrorResponse } from "@/lib/http/route-helpers";
import { getLearnerProgress } from "@/lib/learning/progress";

/**
 * The signed-in learner's own progress.
 *
 * Scoped entirely to the session's learner. There is no parameter for reading
 * anyone else's progress, and no ranking or comparison is computed anywhere.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const guard = await guardRead(request);
  if (!guard.ok) return guard.response;

  try {
    return NextResponse.json(await getLearnerProgress(guard.session.userId));
  } catch (error) {
    return learningErrorResponse(error);
  }
}
