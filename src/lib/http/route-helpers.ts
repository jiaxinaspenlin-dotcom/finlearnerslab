import "server-only";

import { NextResponse, type NextRequest } from "next/server";

import { LearningError } from "@/lib/learning/service";
import {
  SESSION_COOKIE_NAME,
  resolveSessionFromToken,
  touchSession,
  type ResolvedSession,
} from "@/lib/session/session";

import { isSameOrigin } from "./origin";

/**
 * The authorization boundary every learning route passes through.
 *
 * Identity comes from the session cookie and nowhere else. No route accepts a
 * user id, a learning-session id, a Ludwitt app id, or an event name from the
 * request — there is no parameter through which to supply one.
 */

export type Guarded =
  | { readonly ok: true; readonly session: ResolvedSession }
  | { readonly ok: false; readonly response: NextResponse };

/**
 * Guards a state-changing request: same-origin, then a live session.
 *
 * `SameSite=Lax` already blocks cross-site POSTs from carrying the cookie; the
 * origin check is the second layer.
 */
export async function guardMutation(request: NextRequest): Promise<Guarded> {
  if (!isSameOrigin(request)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return guardRead(request);
}

/** Guards a read: a live session, resolved from the cookie. */
export async function guardRead(request: NextRequest): Promise<Guarded> {
  const session = await resolveSessionFromToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value,
  );

  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Launch FinLearnersLab from Ludwitt/Hult." },
        { status: 401 },
      ),
    };
  }

  return { ok: true, session };
}

/** Records genuine activity so a live session stays inside the resume window. */
export async function markActive(session: ResolvedSession): Promise<void> {
  await touchSession(session.sessionId);
}

/**
 * Maps a domain error to a response.
 *
 * `issues` are field paths and reasons produced by our own validation — never
 * submitted values, which are the learner's private financial answers.
 */
export function learningErrorResponse(error: unknown): NextResponse {
  if (error instanceof LearningError) {
    const status = {
      LAB_NOT_FOUND: 404,
      SCENARIO_NOT_FOUND: 404,
      CONTENT_NOT_SEEDED: 500,
      INVALID_RESPONSE: 400,
      REQUIREMENTS_NOT_MET: 409,
    }[error.code];

    // A seeding failure is our problem, not the learner's: say nothing specific.
    if (status === 500) {
      console.error(`[learning] ${error.code}: ${error.message}`);
      return NextResponse.json(
        { error: "FinLearnersLab is not ready. Please try again shortly." },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { error: error.message, code: error.code, issues: error.issues },
      { status },
    );
  }

  console.error(
    `[learning] unexpected ${error instanceof Error ? error.name : "error"}`,
  );
  return NextResponse.json(
    { error: "Something went wrong." },
    { status: 500 },
  );
}

/** Parses a JSON body, treating an absent or malformed one as empty. */
export async function readJsonBody(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
