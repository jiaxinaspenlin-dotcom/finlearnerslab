import "server-only";

import { env } from "@/lib/env";

import { LUDWITT_TIMEOUT_MS } from "./transport";
import { buildMetricsUrl, ludwittMetricsSchema, type LudwittMetrics } from "./types";

/**
 * Server-only client for the Ludwitt metrics endpoint.
 *
 * Ludwitt/Hult is the AUTHORITATIVE source for official cohort metrics. FinLearnersLab
 * deliberately does not compute `unique_users` or `qualified_users` locally —
 * this client exists so the required snapshot evidence can be captured from the
 * platform itself.
 *
 * The API key never reaches the browser: this module is `server-only`, and no
 * route returns its raw response to a client.
 */

export class LudwittMetricsError extends Error {
  readonly reason: "HTTP_ERROR" | "MALFORMED_RESPONSE" | "NETWORK_ERROR";
  readonly httpStatus: number | undefined;

  constructor(
    reason: LudwittMetricsError["reason"],
    message: string,
    httpStatus?: number,
  ) {
    super(message);
    this.name = "LudwittMetricsError";
    this.reason = reason;
    this.httpStatus = httpStatus;
  }
}

export interface FetchLudwittMetricsOptions {
  /** Optional ISO-8601 point in time. Percent-encoded into the query string. */
  readonly asOf?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Fetches the platform's metrics for this app.
 *
 * Throws on a non-200, a malformed body, or a network failure — a metrics
 * snapshot that silently reports zeroes would be worse than an error, because it
 * would be recorded as evidence.
 */
export async function fetchLudwittMetrics(
  options: FetchLudwittMetricsOptions = {},
): Promise<LudwittMetrics> {
  const url = buildMetricsUrl(
    env.ludwitt.apiBase,
    env.ludwitt.appId,
    options.asOf,
  );
  const doFetch = options.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await doFetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${env.ludwitt.apiKey}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? LUDWITT_TIMEOUT_MS),
    });
  } catch {
    // The underlying error may embed the request URL; it is not propagated.
    throw new LudwittMetricsError(
      "NETWORK_ERROR",
      "Could not reach the Ludwitt metrics endpoint",
    );
  }

  if (!response.ok) {
    throw new LudwittMetricsError(
      "HTTP_ERROR",
      `Ludwitt metrics endpoint returned HTTP ${response.status}`,
      response.status,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new LudwittMetricsError(
      "MALFORMED_RESPONSE",
      "Ludwitt metrics response was not valid JSON",
      response.status,
    );
  }

  // Both counts must be integers. A float, a numeric string, or a missing field
  // is rejected rather than coerced — this number becomes submission evidence.
  const parsed = ludwittMetricsSchema.safeParse(body);
  if (!parsed.success) {
    throw new LudwittMetricsError(
      "MALFORMED_RESPONSE",
      "Ludwitt metrics response did not match the expected schema",
      response.status,
    );
  }

  return parsed.data;
}
