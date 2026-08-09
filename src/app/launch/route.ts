import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/lib/env";
import { verifyLaunchToken, type LaunchFailureReason } from "@/lib/ludwitt/jwt";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  startLearningSession,
} from "@/lib/session/session";

/**
 * The Ludwitt/Hult launch endpoint.
 *
 *   Ludwitt launcher → GET /launch?token={JWT} → verify → session → redirect
 *
 * Implemented as a Route Handler rather than a page because it must set a cookie,
 * which a Server Component render cannot do.
 *
 * Two things this route is careful about:
 *
 *  * The JWT arrives in the query string, so the response carries
 *    `Referrer-Policy: no-referrer`. Without it the browser would send the full
 *    launch URL — token included — as the `Referer` on the very next request.
 *  * A failed launch redirects to a static page with NO reason in the URL. The
 *    learner sees one safe message; the reason code stays server-side.
 */

/** Always evaluated per request — there is nothing static about a launch. */
export const dynamic = "force-dynamic";

/** Where a verified learner lands. */
const LAUNCH_DESTINATION = "/labs";

/** Where an unverified visitor lands. Carries no diagnostic detail. */
const LAUNCH_FAILURE_DESTINATION = "/launch/error";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("token");

  const verification = await verifyLaunchToken(token, {
    jwtSecret: env.ludwitt.jwtSecret,
    expectedAppId: env.ludwitt.appId,
  });

  if (!verification.ok) {
    logLaunchFailure(verification.reason);
    return harden(redirectTo(LAUNCH_FAILURE_DESTINATION));
  }

  const session = await startLearningSession(verification.claims);

  const response = harden(redirectTo(LAUNCH_DESTINATION));

  response.cookies.set(
    SESSION_COOKIE_NAME,
    session.token,
    sessionCookieOptions(session.expiresAt),
  );

  return response;
}

/**
 * Redirects using a RELATIVE `Location`, which the browser resolves against the
 * host the learner actually used.
 *
 * Not `NextResponse.redirect(new URL(path, request.url))`: `request.url` is
 * reconstructed from proxy and host headers and can name a different host than
 * the browser is on — `127.0.0.1` becoming `localhost`, or an internal hostname
 * behind a proxy. That silently changes origin mid-redirect, and the session
 * cookie we just set for one host is then not sent to the other, so the learner
 * lands on "Launch FinLearnersLab from Ludwitt/Hult." holding a perfectly valid session.
 *
 * A relative Location cannot have that problem. RFC 7231 permits it.
 */
function redirectTo(path: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: path },
  });
}

/**
 * Applies the response headers that matter for a URL containing a credential.
 *
 * `no-referrer` is the important one: it applies to the request the browser makes
 * next, which is the redirect target — so the token cannot travel onward in a
 * `Referer` header, not even to our own origin, where it would land in logs.
 */
function harden(response: NextResponse): NextResponse {
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  return response;
}

/**
 * Records WHY a launch failed, and nothing else.
 *
 * The reason code is a fixed enum member — there is no interpolation of the
 * token, the claims, or any error text from the crypto layer.
 */
function logLaunchFailure(reason: LaunchFailureReason): void {
  console.warn(`[launch] rejected reason=${reason}`);
}
