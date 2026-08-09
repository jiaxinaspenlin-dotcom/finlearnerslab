import { NextResponse, type NextRequest } from "next/server";

import {
  guardMutation,
  learningErrorResponse,
  markActive,
  readJsonBody,
} from "@/lib/http/route-helpers";
import { submitScenario } from "@/lib/learning/service";

/**
 * Submits one scenario decision.
 *
 * The body carries ONLY the learner's answer, under `response`. The learner, the
 * learning session, the lab, and the event name are all resolved server-side —
 * the lab and scenario come from the URL path and are validated against the
 * authored content registry, never trusted as free text.
 */
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; scenarioSlug: string }> },
): Promise<NextResponse> {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  const { slug, scenarioSlug } = await context.params;
  const body = await readJsonBody(request);
  const response =
    typeof body === "object" && body !== null && "response" in body
      ? (body as { response: unknown }).response
      : undefined;

  try {
    const outcome = await submitScenario(
      guard.session,
      slug,
      scenarioSlug,
      response,
    );
    await markActive(guard.session);

    return NextResponse.json({
      labSlug: outcome.labSlug,
      scenarioSlug: outcome.scenarioSlug,
      attemptNumber: outcome.attemptNumber,
      // The server's own evaluation. A client cannot submit a result.
      result: outcome.result,
    });
  } catch (error) {
    return learningErrorResponse(error);
  }
}
