import { z } from "zod";

/**
 * Identifiers issued by the Ludwitt/Hult platform.
 *
 * The integration spec described `app_id` and `sub` as UUIDs, and FinLearnersLab
 * validated them as such. The platform actually issues prefixed opaque
 * identifiers — `le_341a97f778fba1030b0466` — so a UUID check rejected a
 * perfectly valid app id, and the Postgres `uuid` columns would have refused the
 * insert even if it had passed.
 *
 * The constraint is relaxed, not removed. These identifiers arrive from outside
 * the application and end up in URLs and database rows, so they still have to be
 * bounded and free of anything that could confuse a path or a query:
 *
 *   * 8–128 characters — long enough for a UUID or a prefixed token, short
 *     enough that nothing absurd reaches the database;
 *   * letters, digits, underscore, hyphen only — which is a superset of the UUID
 *     alphabet, so previously valid identifiers stay valid.
 *
 * Deliberately NOT a permissive `z.string()`: an identifier is interpolated into
 * `/apps/{app_id}/events`, and an unconstrained one is how a path separator or a
 * query character ends up somewhere it should not be.
 */
const PLATFORM_IDENTIFIER = /^[A-Za-z0-9_-]{8,128}$/;

export const platformIdentifierSchema = z
  .string()
  .regex(PLATFORM_IDENTIFIER, {
    error:
      "must be an identifier issued by Ludwitt/Hult (8–128 characters: letters, digits, underscore, hyphen)",
  });

export function isPlatformIdentifier(value: unknown): value is string {
  return platformIdentifierSchema.safeParse(value).success;
}
