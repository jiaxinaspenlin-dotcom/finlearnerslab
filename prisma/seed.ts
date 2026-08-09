import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

/**
 * Idempotent content seed.
 *
 * Lab and scenario content is AUTHORED in typed TypeScript under
 * `src/content/labs/` — that is the source of truth. This script upserts it into
 * Postgres by slug so that `Attempt` / `LabProgress` rows have real foreign keys.
 *
 * Running it repeatedly is safe and is expected on every deploy.
 *
 * Stage 2C populates `src/content/labs/`; until then this seed is a working
 * no-op that proves the wiring (connection, upsert path, exit codes).
 */

const connectionString =
  process.env["DIRECT_DATABASE_URL"] || process.env["DATABASE_URL"];

if (!connectionString) {
  console.error("Seed failed: DATABASE_URL is not set.");
  process.exit(1);
}

// Seeding writes schema-shaped data, so it uses the DIRECT connection when one
// is configured — the same rule migrations follow.
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main(): Promise<void> {
  // Stage 2C: import the lab modules and upsert Lab + Scenario rows here.
  const labCount = await prisma.lab.count();
  console.log(`Seed complete. Labs currently in database: ${labCount}`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error("Seed failed:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
