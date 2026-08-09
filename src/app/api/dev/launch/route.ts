import { NextResponse, type NextRequest } from "next/server";

import {
  createSyntheticLaunchToken,
  isDevLaunchAvailable,
} from "@/lib/dev/synthetic-launch";
import { env } from "@/lib/env";

/**
 * Development-only synthetic launcher.
 *
 * Mints a valid launch token and redirects into the real `/launch` route, so the
 * development path exercises exactly the same verification, session creation, and
 * event flow that a genuine Ludwitt launch does. There is no separate "dev
 * session" code path to drift out of sync.
 *
 * FAILS CLOSED. In production this returns 404 — indistinguishable from a route
 * that does not exist, which is the point.
 */

export const dynamic = "force-dynamic";

/** Only labels that produce a clean, predictable synthetic identity. */
const LABEL_PATTERN = /^[a-z0-9-]{1,16}$/;

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isDevLaunchAvailable(env)) {
    // Deliberately a bare 404: no explanation, no hint that the route exists
    // under other conditions.
    return new NextResponse(null, { status: 404 });
  }

  const requested = request.nextUrl.searchParams.get("learner") ?? "a";
  const label = LABEL_PATTERN.test(requested) ? requested : "a";

  const { token } = await createSyntheticLaunchToken(env, label);

  // A RELATIVE Location, for the same reason `/launch` uses one: an absolute URL
  // built from `request.url` can name a different host than the browser is on
  // (127.0.0.1 becoming localhost), which would set the session cookie on one
  // origin and then navigate to another.
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: `/launch?token=${encodeURIComponent(token)}` },
  });
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "no-store");
  return response;
}
