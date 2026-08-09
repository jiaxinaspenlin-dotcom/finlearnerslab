import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/lib/env";
import {
  OAUTH_TRANSACTION_COOKIE,
  buildAuthorizeUrl,
  createTransaction,
  sealTransaction,
} from "@/lib/ludwitt/oauth";

/**
 * Starts a Ludwitt sign-in.
 *
 * Mints a CSRF `state` and a PKCE verifier, seals them into a short-lived signed
 * cookie, and redirects the browser to Ludwitt's consent screen. The verifier
 * never leaves the server; only its SHA-256 challenge is sent.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest): Promise<NextResponse> {
  const transaction = createTransaction();

  const response = NextResponse.redirect(buildAuthorizeUrl(transaction), 303);

  response.cookies.set(OAUTH_TRANSACTION_COOKIE, sealTransaction(transaction), {
    httpOnly: true,
    secure: env.isProduction,
    // `Lax` so the cookie survives the top-level redirect back from Ludwitt.
    sameSite: "lax",
    path: "/auth",
    maxAge: 10 * 60,
  });

  response.headers.set("Cache-Control", "no-store");
  return response;
}
