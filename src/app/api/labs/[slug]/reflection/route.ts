import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";

import {
  guardMutation,
  learningErrorResponse,
  markActive,
  readJsonBody,
} from "@/lib/http/route-helpers";
import { saveReflection } from "@/lib/learning/service";

/**
 * Saves a learner's private reflection.
 *
 * The text is stored against the learner and is never sent to Ludwitt, never
 * shown to another learner, and never logged.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  response: z
    .string()
    .trim()
    .min(1, { error: "cannot be empty" })
    .max(4000, { error: "is longer than this reflection allows" }),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  const { slug } = await context.params;
  const parsed = bodySchema.safeParse(await readJsonBody(request));

  if (!parsed.success) {
    // Field names and reasons only; the reflection text is never echoed.
    return NextResponse.json(
      {
        error: "That reflection could not be saved.",
        code: "INVALID_RESPONSE",
        issues: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "response"}: ${issue.message}`,
        ),
      },
      { status: 400 },
    );
  }

  try {
    const saved = await saveReflection(guard.session, slug, parsed.data.response);
    await markActive(guard.session);

    return NextResponse.json({ savedAt: saved.savedAt.toISOString() });
  } catch (error) {
    return learningErrorResponse(error);
  }
}
