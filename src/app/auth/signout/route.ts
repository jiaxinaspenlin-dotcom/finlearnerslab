import { NextResponse, type NextRequest } from "next/server";

import { isSameOrigin } from "@/lib/http/origin";
import { revokeToken } from "@/lib/ludwitt/oauth";
import {
  forgetTokens,
  getStoredTokens,
} from "@/lib/session/oauth-session";
import {
  SESSION_COOKIE_NAME,
  resolveSessionFromToken,
  revokeSession,
} from "@/lib/session/session";

/**
 * Signs a learner out.
 *
 * Revokes the token upstream so Ludwitt stops trusting it, forgets it locally,
 * revokes the FinLearnersLab session so the cookie cannot be replayed, and
 * clears the cookie. A learner's attempts, reflections, and progress are
 * untouched — signing back in resumes exactly where they left off.
 *
 * POST-only and origin-checked: a sign-out triggered by a foreign page is still
 * CSRF, even though the damage is only inconvenience.
 */
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const session = await resolveSessionFromToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value,
  );

  if (session) {
    const tokens = await getStoredTokens(session.ludwittUserId);
    if (tokens) {
      // Best-effort; a failure here must not block signing out locally.
      await revokeToken(tokens.refreshToken);
      await forgetTokens(session.ludwittUserId);
    }
    await revokeSession(session.sessionId);
  }

  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: "/", "Cache-Control": "no-store" },
  });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
