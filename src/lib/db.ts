import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

/**
 * Shared Prisma client.
 *
 * Prisma 7 connects through a driver adapter rather than a connection string on
 * the client. `@prisma/adapter-pg` (node-postgres) is used for both local
 * Postgres and Neon, because Neon's pooled endpoint speaks the standard Postgres
 * wire protocol — one adapter covers every environment.
 *
 * The client is cached on `globalThis` so Next.js hot-reloading in development
 * does not open a new pool on every edit. In production each serverless instance
 * gets exactly one client, and `DATABASE_URL` is expected to be a POOLED
 * connection string (see docs/DEPLOYMENT.md) so concurrent invocations cannot
 * exhaust Postgres connections.
 */
const globalForPrisma = globalThis as unknown as {
  finlearnersLabPrisma: PrismaClient | undefined;
};

function createClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: env.databaseUrl,
    // Small per-instance pool: serverless scales out horizontally, so a large
    // pool per instance multiplies into connection exhaustion rather than
    // throughput. The upstream pooler does the real multiplexing.
    max: env.isProduction ? 5 : 10,
  });

  return new PrismaClient({
    adapter,
    // Never `query` in production: parameters can contain learner responses.
    log: env.isProduction ? ["error"] : ["warn", "error"],
  });
}

export const prisma: PrismaClient = globalForPrisma.finlearnersLabPrisma ?? createClient();

if (!env.isProduction) {
  globalForPrisma.finlearnersLabPrisma = prisma;
}
