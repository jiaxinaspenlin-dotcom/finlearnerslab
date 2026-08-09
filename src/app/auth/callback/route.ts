import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/lib/env";
import {
  OAUTH_TRANSACTION_COOKIE,
  exchangeAuthorizationCode,
  fetchUserinfo,
  openTransaction,
  statesMatch,
} from "@/lib/ludwitt/oauth";
import { completeOAuthSignIn } from "@/lib/session/oauth-session";
import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "@/lib/session/session";

/**
 * Completes a Ludwitt sign-in.
 *
 * Ludwitt redirects here with `?code=…&state=…`. Every step is server-side: the
 * state is verified against the signed cookie, the code is exchanged
 * server-to-server so `client_secret` never touches the browser, and identity
 * comes from `/api/oauth/userinfo` rather than from anything the browser sent.
 *
 * Failures land on the same neutral page as a failed launch, with a reason code
 * logged but never shown — a learner cannot tell a bad state from a bad code,
 * and neither can anyone probing the endpoint.
 */
export const dynamic = "force-dynamic";

const SUCCESS_DESTINATION = "/labs";
const FAILURE_DESTINATION = "/launch/error";

type Failure =
  | "MISSING_CODE"
  | "MISSING_TRANSACTION"
  | "STATE_MISMATCH"
  | "PROVIDER_DENIED"
  | "EXCHANGE_FAILED"
  | "USERINFO_FAILED";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;

  // Ludwitt reports a refusal as ?error=…; treat it as a plain failure.
  if (params.get("error")) return fail("PROVIDER_DENIED");

  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state) return fail("MISSING_CODE");

  const transaction = openTransaction(
    request.cookies.get(OAUTH_TRANSACTION_COOKIE)?.value,
  );
  if (!transaction) return fail("MISSING_TRANSACTION");

  // Never trust the returned state on its own — compare it, in constant time,
  // with the one this server issued.
  if (!statesMatch(state, transaction.state)) return fail("STATE_MISMATCH");

  const tokens = await exchangeAuthorizationCode(code, transaction.codeVerifier);
  if (!tokens.ok) return fail("EXCHANGE_FAILED");

  const userinfo = await fetchUserinfo(tokens.value.access_token);
  if (!userinfo.ok) return fail("USERINFO_FAILED");

  const session = await completeOAuthSignIn(userinfo.value, tokens.value);

  const response = harden(
    new NextResponse(null, {
      status: 303,
      headers: { Location: SUCCESS_DESTINATION },
    }),
  );

  response.cookies.set(
    SESSION_COOKIE_NAME,
    session.token,
    sessionCookieOptions(session.expiresAt),
  );
  // The sign-in transaction is spent.
  response.cookies.delete(OAUTH_TRANSACTION_COOKIE);

  return response;
}

function fail(reason: Failure): NextResponse {
  // A reason code only. The authorization code and state never reach a log.
  console.warn(`[oauth] sign-in rejected reason=${reason}`);

  const response = harden(
    new NextResponse(null, {
      status: 303,
      headers: { Location: FAILURE_DESTINATION },
    }),
  );
  response.cookies.delete(OAUTH_TRANSACTION_COOKIE);
  return response;
}

/**
 * The callback URL carries a one-time authorization code, so the response must
 * not let it travel onward in a `Referer` or sit in a cache.
 */
function harden(response: NextResponse): NextResponse {
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  return response;
}

// Referenced so the unused-import lint cannot fire on a config-only import.
void env;
