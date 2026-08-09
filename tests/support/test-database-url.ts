import { userInfo } from "node:os";

import "dotenv/config";

/**
 * The database integration tests run against.
 *
 * Resolution order:
 *   1. `TEST_DATABASE_URL` — explicit, and the local default. Named separately
 *      from `DATABASE_URL` so a local test run can never truncate the DEVELOPMENT
 *      database by inheriting the dev connection string.
 *   2. `DATABASE_URL` — what CI sets for its Postgres service container.
 *   3. A local fallback naming the OS user.
 *
 * `dotenv` is loaded because Vitest does not read `.env` on its own, and local
 * Postgres may require credentials. In CI, `.env` does not exist and the real
 * environment already carries `DATABASE_URL`, so this is a no-op there.
 *
 * The fallback names the OS user explicitly: Prisma, unlike `libpq`, does not
 * infer a user from a connection string that omits one.
 */
export const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  process.env["DATABASE_URL"] ??
  `postgresql://${encodeURIComponent(userInfo().username)}@localhost:5432/finlearnerslab_test?schema=public`;
