import { userInfo } from "node:os";

/**
 * The database integration tests run against.
 *
 * Resolution order:
 *   1. `TEST_DATABASE_URL` — explicit override, always wins.
 *   2. `DATABASE_URL` — what CI sets for its Postgres service container.
 *   3. A local default.
 *
 * The local default names the OS user explicitly. Prisma, unlike `libpq`, does
 * not fall back to the current OS user when a connection string omits one — a
 * userless URL fails with "User was denied access on the database".
 */
export const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  process.env["DATABASE_URL"] ??
  `postgresql://${encodeURIComponent(userInfo().username)}@localhost:5432/finlab_test?schema=public`;
