import "server-only";

import { env } from "@/lib/env";

/**
 * Origin check for state-changing requests.
 *
 * `SameSite=Lax` already stops a cross-site POST from carrying the session
 * cookie, which is the primary CSRF defence. This is the second layer: it rejects
 * any mutating request whose `Origin` is not this deployment, so a browser bug or
 * a future cookie-policy change does not silently become an exploitable gap.
 *
 * A missing `Origin` header is rejected too. Browsers send `Origin` on every POST;
 * its absence means the request did not come from a page we serve.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const allowed = new Set<string>([env.appUrl]);

  // The request's own host is trusted as well, so preview deployments and local
  // ports work without reconfiguring NEXT_PUBLIC_APP_URL for each one.
  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // A malformed request URL should not widen what we accept.
  }

  try {
    return allowed.has(new URL(origin).origin);
  } catch {
    return false;
  }
}
