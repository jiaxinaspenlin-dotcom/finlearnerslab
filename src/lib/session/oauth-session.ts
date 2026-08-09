import "server-only";

import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import type { LudwittTokens, LudwittUserinfo } from "@/lib/ludwitt/oauth";

import { startLearningSession, type StartedSession } from "./session";

/**
 * Turns a completed OAuth sign-in into a FinLearnersLab learning session.
 *
 * Deliberately reuses `startLearningSession`, so OAuth inherits everything that
 * was already built and tested: the learner is keyed on the platform's `sub`
 * rather than email, the 30-minute resume window applies, only the SHA-256 hash
 * of the cookie token is stored, and every downstream route resolves identity
 * from that cookie exactly as before.
 *
 * The tokens are stored separately and are never part of the session the browser
 * holds — the cookie stays opaque and carries no credential.
 */
export async function completeOAuthSignIn(
  userinfo: LudwittUserinfo,
  tokens: LudwittTokens,
  now: Date = new Date(),
): Promise<StartedSession> {
  const started = await startLearningSession(
    {
      sub: userinfo.sub,
      email: userinfo.email,
      // The client id is this deployment's app identity, and it is what
      // `resolveSessionFromToken` checks a session against.
      appId: env.ludwitt.clientId,
      issuedAt: Math.floor(now.getTime() / 1000),
      expiresAt: Math.floor(now.getTime() / 1000) + tokens.expires_in,
    },
    now,
  );

  await storeTokens(userinfo.sub, tokens, now);

  return started;
}

/** Upserts the token pair for a learner, replacing any previous one. */
export async function storeTokens(
  ludwittUserId: string,
  tokens: LudwittTokens,
  now: Date = new Date(),
): Promise<void> {
  const identity = await prisma.ludwittIdentity.findUnique({
    where: { ludwittUserId },
    select: { id: true },
  });

  if (!identity) return;

  const data = {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: new Date(now.getTime() + tokens.expires_in * 1000),
    scope: tokens.scope,
  };

  await prisma.ludwittOAuthToken.upsert({
    where: { identityId: identity.id },
    create: { identityId: identity.id, ...data },
    update: data,
  });
}

/** The stored access token for a learner, or null. Server-side callers only. */
export async function getStoredTokens(
  ludwittUserId: string,
): Promise<{ accessToken: string; refreshToken: string; expiresAt: Date } | null> {
  const identity = await prisma.ludwittIdentity.findUnique({
    where: { ludwittUserId },
    select: {
      tokens: {
        select: { accessToken: true, refreshToken: true, expiresAt: true },
      },
    },
  });

  return identity?.tokens ?? null;
}

/** Forgets a learner's tokens. Used on sign-out, after revoking upstream. */
export async function forgetTokens(ludwittUserId: string): Promise<void> {
  const identity = await prisma.ludwittIdentity.findUnique({
    where: { ludwittUserId },
    select: { id: true },
  });

  if (!identity) return;

  await prisma.ludwittOAuthToken.deleteMany({
    where: { identityId: identity.id },
  });
}
