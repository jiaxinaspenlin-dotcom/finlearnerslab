import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../../src/generated/prisma/client";
import { TEST_DATABASE_URL } from "./test-database-url";

/**
 * Test database access.
 *
 * Integration tests run against a real PostgreSQL database, because the
 * behaviours that matter most here — session resume windows, revoked sessions,
 * unique constraints, cascade deletes — are database behaviours. Mocking Prisma
 * would test the mock.
 *
 * The Ludwitt platform is still always mocked; only the database is real.
 */

export const testDb = new PrismaClient({
  adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }),
});

/**
 * Empties every table.
 *
 * `TRUNCATE ... CASCADE` in one statement rather than ordered deletes: it is
 * faster, and it cannot break when a new foreign key is added later.
 */
export async function resetDatabase(): Promise<void> {
  await testDb.$executeRawUnsafe(`
    TRUNCATE TABLE
      "internal_activity",
      "ludwitt_event_records",
      "attempts",
      "reflections",
      "lab_progress",
      "scenarios",
      "labs",
      "learning_sessions",
      "ludwitt_oauth_tokens",
      "ludwitt_identities",
      "users"
    RESTART IDENTITY CASCADE
  `);
}

export async function disconnectTestDb(): Promise<void> {
  await testDb.$disconnect();
}
