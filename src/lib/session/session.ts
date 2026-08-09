import "server-only";

import { cookies } from "next/headers";

import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import type { LaunchClaims } from "@/lib/ludwitt/jwt";

import {
  SESSION_COOKIE_NAME,
  generateSessionToken,
  hashSessionToken,
} from "./token";

/**
 * Learning sessions, which double as FinLearnersLab application sessions.
 *
 * Everything authoritative — who the learner is, which session is current, which
 * app they launched from — is resolved HERE, from the session cookie. The browser
 * never supplies a user id, a session id, an app id, or an event name; those are
 * not accepted as input anywhere in the application.
 */

/**
 * A relaunch within this window continues the SAME learning session (same UUID,
 * so events stay correlated). Beyond it, a new session is minted.
 */
export const SESSION_RESUME_WINDOW_MS = 30 * 60 * 1000;

/** Absolute session lifetime, enforced server-side via `expiresAt`. */
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export interface ResolvedSession {
  readonly sessionId: string;
  readonly userId: string;
  readonly ludwittUserId: string;
  readonly ludwittAppId: string;
  readonly email: string;
  readonly launchedAt: Date;
  readonly lastActiveAt: Date;
}

export interface StartedSession {
  readonly sessionId: string;
  readonly userId: string;
  /** The raw cookie value. Returned once, to be set on the response, then dropped. */
  readonly token: string;
  readonly expiresAt: Date;
  /** True when an existing session was continued rather than a new one created. */
  readonly resumed: boolean;
}

/**
 * Creates or resumes a learning session for a verified launch.
 *
 * The learner is identified by `claims.sub` — never by email. Email can change on
 * the platform side and is not a stable key; treating it as one would silently
 * fork a learner's history.
 *
 * The raw launch JWT is not passed in and is never stored.
 */
export async function startLearningSession(
  claims: LaunchClaims,
  now: Date = new Date(),
): Promise<StartedSession> {
  const userId = await resolveLearner(claims);

  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const resumable = await prisma.learningSession.findFirst({
    where: {
      userId,
      ludwittAppId: claims.appId,
      revokedAt: null,
      completedAt: null,
      expiresAt: { gt: now },
      lastActiveAt: { gte: new Date(now.getTime() - SESSION_RESUME_WINDOW_MS) },
    },
    orderBy: { lastActiveAt: "desc" },
    select: { id: true },
  });

  if (resumable) {
    // Same session UUID — that is the whole point of resuming, so events before
    // and after the relaunch belong to one session. The cookie token is rotated
    // because the previous one is unrecoverable (only its hash was stored), and
    // rotating on re-authentication is good practice regardless.
    const session = await prisma.learningSession.update({
      where: { id: resumable.id },
      data: { sessionTokenHash: tokenHash, lastActiveAt: now, expiresAt },
      select: { id: true, expiresAt: true },
    });

    return {
      sessionId: session.id,
      userId,
      token,
      expiresAt: session.expiresAt,
      resumed: true,
    };
  }

  const session = await prisma.learningSession.create({
    data: {
      userId,
      ludwittUserId: claims.sub,
      ludwittAppId: claims.appId,
      sessionTokenHash: tokenHash,
      launchedAt: now,
      lastActiveAt: now,
      expiresAt,
    },
    select: { id: true, expiresAt: true },
  });

  return {
    sessionId: session.id,
    userId,
    token,
    expiresAt: session.expiresAt,
    resumed: false,
  };
}

/**
 * Finds or creates the internal learner behind a launch.
 *
 * Keyed on `ludwittUserId` (the JWT `sub`). Email is stored so a learner can see
 * their own signed-in identity, and is refreshed when it changes — but it is
 * never the lookup key.
 */
async function resolveLearner(claims: LaunchClaims): Promise<string> {
  const existing = await prisma.ludwittIdentity.findUnique({
    where: { ludwittUserId: claims.sub },
    select: { userId: true, email: true },
  });

  if (existing) {
    if (existing.email !== claims.email) {
      await prisma.ludwittIdentity.update({
        where: { ludwittUserId: claims.sub },
        data: { email: claims.email },
      });
    }
    return existing.userId;
  }

  const user = await prisma.user.create({
    data: {
      ludwittIdentity: {
        create: { ludwittUserId: claims.sub, email: claims.email },
      },
    },
    select: { id: true },
  });

  return user.id;
}

/**
 * Resolves a session from a raw cookie token.
 *
 * Returns null — never throws — for every rejection case: unknown token, revoked
 * session, expired session, or a session belonging to a different Ludwitt app
 * than this deployment is configured for.
 */
export async function resolveSessionFromToken(
  token: string | null | undefined,
  now: Date = new Date(),
): Promise<ResolvedSession | null> {
  if (!token) return null;

  const session = await prisma.learningSession.findUnique({
    where: { sessionTokenHash: hashSessionToken(token) },
    select: {
      id: true,
      userId: true,
      ludwittUserId: true,
      ludwittAppId: true,
      launchedAt: true,
      lastActiveAt: true,
      expiresAt: true,
      revokedAt: true,
      user: { select: { ludwittIdentity: { select: { email: true } } } },
    },
  });

  if (!session) return null;
  if (session.revokedAt !== null) return null;
  if (session.expiresAt <= now) return null;

  // Defence in depth: a session minted against a different app id must not be
  // usable after the deployment is repointed.
  if (session.ludwittAppId !== env.ludwitt.appId) return null;

  return {
    sessionId: session.id,
    userId: session.userId,
    ludwittUserId: session.ludwittUserId,
    ludwittAppId: session.ludwittAppId,
    email: session.user.ludwittIdentity?.email ?? "",
    launchedAt: session.launchedAt,
    lastActiveAt: session.lastActiveAt,
  };
}

/**
 * Resolves the current session from the request's cookies.
 *
 * This is the ONLY way route handlers and server components learn who the
 * learner is.
 */
export async function getCurrentSession(): Promise<ResolvedSession | null> {
  const store = await cookies();
  return resolveSessionFromToken(store.get(SESSION_COOKIE_NAME)?.value);
}

/** Records genuine activity. Used to keep a live session inside the resume window. */
export async function touchSession(
  sessionId: string,
  now: Date = new Date(),
): Promise<void> {
  await prisma.learningSession.update({
    where: { id: sessionId },
    data: { lastActiveAt: now },
  });
}

/** Ends a session. A revoked session can never be resumed or used again. */
export async function revokeSession(
  sessionId: string,
  now: Date = new Date(),
): Promise<void> {
  await prisma.learningSession.update({
    where: { id: sessionId },
    data: { revokedAt: now },
  });
}

/** Cookie attributes. `secure` only in production so local http development works. */
export function sessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: env.isProduction,
    // The launch is a cross-site top-level navigation from Ludwitt, so `Strict`
    // risks the cookie being withheld on that redirect chain. `Lax` still blocks
    // cross-site POSTs, which is the CSRF property we need.
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}

export { SESSION_COOKIE_NAME };
