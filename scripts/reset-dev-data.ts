import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

/**
 * Deletes LEARNER data from a development or test database.
 *
 * End-to-end runs create a fresh synthetic learner per test, so `finlearnerslab_dev`
 * accumulates them. This clears that out without touching authored content.
 *
 * It deletes:  users, Ludwitt identities, learning sessions, attempts,
 *              reflections, lab progress, event records, internal activity.
 * It keeps:    labs and scenarios — the authored curriculum.
 *
 * ## The guards, and why each one exists
 *
 * This script issues unconditional DELETEs, so it refuses to run unless it can
 * prove it is pointed at a development database:
 *
 *  1. `NODE_ENV` must not be "production".
 *  2. `LUDWITT_ENV` must not be "production" — the environment that actually
 *     decides which platform this deployment belongs to.
 *  3. The database NAME must be exactly `finlearnerslab_dev` or `finlearnerslab_test`. A
 *     connection string that happens to be reachable is not enough; the name is
 *     checked because a mistyped or inherited `DATABASE_URL` is the realistic way
 *     this goes wrong.
 *  4. The host must be local. A remote host is refused outright.
 *
 * Any failure aborts with a non-zero exit and deletes nothing.
 */

const ALLOWED_DATABASES = new Set(["finlearnerslab_dev", "finlearnerslab_test"]);
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "::1", ""]);

function refuse(reason: string): never {
  console.error(`Refusing to reset development data: ${reason}`);
  process.exit(1);
}

// Targets the DEVELOPMENT database. `TEST_DATABASE_URL` is deliberately not
// consulted: the test suite truncates its own database before every test, so it
// never needs cleaning, and reading it here would silently point this script at
// the wrong place.
const connectionString =
  process.env["DIRECT_DATABASE_URL"] || process.env["DATABASE_URL"];

if (!connectionString) refuse("no database connection string is configured");

if (process.env["NODE_ENV"] === "production") {
  refuse('NODE_ENV is "production"');
}

if (process.env["LUDWITT_ENV"] === "production") {
  refuse('LUDWITT_ENV is "production"');
}

let url: URL;
try {
  url = new URL(connectionString);
} catch {
  refuse("the database connection string is not a valid URL");
}

const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
if (!ALLOWED_DATABASES.has(databaseName)) {
  refuse(
    `the database is named "${databaseName}", not one of ${[...ALLOWED_DATABASES].join(" or ")}`,
  );
}

if (!ALLOWED_HOSTS.has(url.hostname)) {
  refuse(`the database host "${url.hostname}" is not local`);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function main(): Promise<void> {
  const before = {
    users: await prisma.user.count(),
    sessions: await prisma.learningSession.count(),
    attempts: await prisma.attempt.count(),
    events: await prisma.ludwittEventRecord.count(),
  };

  // Learner tables only. `labs` and `scenarios` are deliberately absent, and the
  // cascade from `users` removes identities, sessions, attempts, reflections,
  // progress, event records, and internal activity.
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "internal_activity",
      "ludwitt_event_records",
      "attempts",
      "reflections",
      "lab_progress",
      "learning_sessions",
      "ludwitt_oauth_tokens",
      "ludwitt_identities",
      "users"
    RESTART IDENTITY CASCADE
  `);

  const labs = await prisma.lab.count();
  const scenarios = await prisma.scenario.count();

  console.log(
    `Cleared ${before.users} learners, ${before.sessions} sessions, ` +
      `${before.attempts} attempts, and ${before.events} event records from ` +
      `"${databaseName}".`,
  );
  console.log(`Authored content untouched: ${labs} labs, ${scenarios} scenarios.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error: unknown) => {
    console.error("Reset failed:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
