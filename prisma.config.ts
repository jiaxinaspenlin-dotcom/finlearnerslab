import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma CLI configuration (migrate / introspect / studio).
 *
 * Connection strategy — see docs/DEPLOYMENT.md:
 *
 *   DATABASE_URL         Runtime connection. In production this is Neon's POOLED
 *                        connection string, because Vercel's serverless functions
 *                        would otherwise exhaust direct Postgres connections.
 *   DIRECT_DATABASE_URL  Direct (unpooled) connection. Migrations and introspection
 *                        must not run through a transaction pooler, so the CLI
 *                        prefers this when it is set.
 *
 * Locally, only DATABASE_URL is set and both paths use it.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // `||` rather than `??` on purpose: an empty string is how `.env.example`
    // represents "not configured", and it must fall through to DATABASE_URL.
    url: process.env["DIRECT_DATABASE_URL"] || process.env["DATABASE_URL"],
  },
});
