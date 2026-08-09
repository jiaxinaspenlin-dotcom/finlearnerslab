import { NextResponse, type NextRequest } from "next/server";

import { isSameOrigin } from "@/lib/http/origin";
import { sendLudwittEvent } from "@/lib/ludwitt/client";
import {
  SESSION_COOKIE_NAME,
  resolveSessionFromToken,
  touchSession,
} from "@/lib/session/session";

/**
 * Session heartbeat.
 *
 * The browser pings this while a learning session is genuinely active. Note what
 * it does NOT do: it reads no request body at all. The event name, the user id,
 * and the session id are not accepted as input — they are resolved server-side
 * from the session cookie. A caller cannot heartbeat for someone else's session,
 * nor coax this route into sending a different event type, because there is no
 * input channel through which to try.
 *
 * An expired or revoked session resolves to null and is refused.
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  // `SameSite=Lax` already blocks cross-site POSTs; this is the second layer.
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Read the cookie from the request rather than via `next/headers`, so this
  // handler is a plain function of its request and can be tested directly.
  const session = await resolveSessionFromToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value,
  );

  if (!session) {
    return NextResponse.json({ error: "No active session" }, { status: 401 });
  }

  await touchSession(session.sessionId);

  // Delivery failure must never fail the learner's request. The outcome is
  // recorded in LudwittEventRecord either way.
  try {
    await sendLudwittEvent({
      event: "session_heartbeat",
      userId: session.ludwittUserId,
      sessionId: session.sessionId,
      metadata: {},
    });
  } catch (error) {
    console.warn(
      `[heartbeat] event send raised ${error instanceof Error ? error.name : "an error"}`,
    );
  }

  // Nothing about the platform, the app id, or delivery status is returned to
  // the browser.
  return NextResponse.json({ ok: true });
}
