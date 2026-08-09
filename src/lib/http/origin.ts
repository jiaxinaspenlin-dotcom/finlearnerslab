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
 * The comparison is `Origin` against `Host` — the classic CSRF check. A page on
 * another site cannot forge `Origin` (browsers set it), and `Host` is the name
 * the browser used to reach us, so a match means the request came from a page we
 * served.
 *
 * Deliberately NOT compared against `new URL(request.url).origin`: Next
 * reconstructs that from proxy and host headers and can report a different host
 * than the browser is actually on — `127.0.0.1` arriving as `localhost`. That
 * mismatch rejected every legitimate same-origin POST with a 403.
 *
 * A missing `Origin` is rejected too. Browsers send it on every POST; its absence
 * means the request did not come from a page we serve.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  if (originHost === "") return false;

  // Behind a proxy the original host arrives in `x-forwarded-host`; `host` then
  // names the internal upstream, which the browser never saw.
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = (forwardedHost ?? request.headers.get("host") ?? "").toLowerCase();

  if (host !== "" && originHost === host) return true;

  // Fall back to the configured public URL, for deployments that rewrite Host.
  try {
    if (originHost === new URL(env.appUrl).host.toLowerCase()) return true;
  } catch {
    // A malformed configured URL must not widen what we accept.
  }

  return false;
}
