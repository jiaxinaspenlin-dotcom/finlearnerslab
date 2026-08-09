import { z } from "zod";

import { platformIdentifierSchema } from "./identifiers";

/**
 * The Ludwitt/Hult platform contract.
 *
 * Safe to import from anywhere — this module holds names and shapes only, never
 * configuration and never credentials.
 */

/**
 * The ONLY event names the Learning Events API accepts.
 *
 * FinLearnersLab does not invent custom names. Richer internal analytics
 * (`lab_opened`, `option_selected`, …) are recorded in `InternalActivity` and are
 * never sent to the platform.
 */
export const LUDWITT_EVENTS = [
  "lesson_started",
  "lesson_completed",
  "quiz_submitted",
  "session_heartbeat",
] as const;

export type LudwittEvent = (typeof LUDWITT_EVENTS)[number];

/** HTTP status the Learning Events API returns on success. Nothing else counts. */
export const LUDWITT_EVENT_ACCEPTED_STATUS = 202;

/**
 * The exact wire payload. `event`, `user_id`, and `session_id` are required;
 * `metadata` is optional.
 *
 * Note the snake_case field names — this is the platform's shape, not FinLearnersLab's.
 */
export const ludwittEventPayloadSchema = z.object({
  event: z.enum(LUDWITT_EVENTS),
  // The platform's identifier for the learner (the JWT `sub`).
  user_id: platformIdentifierSchema,
  // FinLearnersLab's own learning-session id, which really is a UUID.
  session_id: z.uuid(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type LudwittEventPayload = z.infer<typeof ludwittEventPayloadSchema>;

/**
 * The metrics response. Both counts must be integers; anything else is treated
 * as a malformed response rather than coerced into a number we then display.
 */
export const ludwittMetricsSchema = z.object({
  unique_users: z.int(),
  qualified_users: z.int(),
});

export type LudwittMetrics = z.infer<typeof ludwittMetricsSchema>;

/**
 * Builds the Learning Events endpoint.
 *
 * `apiBase` always comes from the validated environment, which derives it from
 * `LUDWITT_ENV` alone — so a sandbox configuration cannot produce a production
 * URL here.
 */
export function buildEventsUrl(apiBase: string, appId: string): string {
  return `${trimBase(apiBase)}/apps/${encodeURIComponent(appId)}/events`;
}

/**
 * Builds the metrics endpoint, optionally pinned to a point in time.
 *
 * `as_of` is percent-encoded via `URLSearchParams`, so an ISO-8601 timestamp's
 * colons are escaped rather than passed through raw.
 */
export function buildMetricsUrl(
  apiBase: string,
  appId: string,
  asOf?: string,
): string {
  const url = `${trimBase(apiBase)}/apps/${encodeURIComponent(appId)}/metrics`;
  if (asOf === undefined) return url;

  const query = new URLSearchParams({ as_of: asOf });
  return `${url}?${query.toString()}`;
}

function trimBase(apiBase: string): string {
  return apiBase.replace(/\/+$/, "");
}
