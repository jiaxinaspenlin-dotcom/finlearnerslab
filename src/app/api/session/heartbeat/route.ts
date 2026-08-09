import { NextResponse, type NextRequest } from "next/server";

import { guardMutation, markActive } from "@/lib/http/route-helpers";
import { sendLudwittEvent } from "@/lib/ludwitt/client";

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
 * Uses the same `guardMutation` as every other mutating route (same-origin, then
 * a live session), rather than repeating those checks by hand — one guard means
 * one place to get right.
 *
 * An expired or revoked session resolves to null and is refused with 401, which
 * is the signal the client uses to stop beating for good.
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await guardMutation(request);
  if (!guard.ok) return guard.response;

  await markActive(guard.session);

  // Delivery failure must never fail the learner's request. The outcome is
  // recorded in LudwittEventRecord either way.
  try {
    await sendLudwittEvent({
      event: "session_heartbeat",
      userId: guard.session.ludwittUserId,
      sessionId: guard.session.sessionId,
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
