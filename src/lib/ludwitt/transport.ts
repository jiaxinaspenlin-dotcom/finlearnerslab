import "server-only";

import {
  LUDWITT_EVENT_ACCEPTED_STATUS,
  type LudwittEventPayload,
} from "./types";

/**
 * HTTP transport for the Ludwitt Learning Events API.
 *
 * Deliberately separated from persistence (`./client`) so the retry, timeout,
 * and status rules can be tested against a mocked `fetch` with no database.
 *
 * Nothing here logs a URL with credentials, an `Authorization` header, or a
 * response body. Only status codes and reason codes are ever surfaced.
 */

/** Per-attempt request timeout. */
export const LUDWITT_TIMEOUT_MS = 5_000;

/**
 * Backoff between retries. Two entries means at most two retries — three
 * attempts total.
 */
export const LUDWITT_RETRY_DELAYS_MS = [250, 750] as const;

export interface LudwittTransportConfig {
  readonly apiBase: string;
  readonly appId: string;
  readonly apiKey: string;
  /** Overridable so tests need not wait on real backoff. */
  readonly retryDelaysMs?: readonly number[];
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export interface LudwittDeliveryResult {
  readonly delivered: boolean;
  /** Total attempts made, including the first. */
  readonly attemptCount: number;
  /** Present whenever the platform actually responded. */
  readonly lastHttpStatus: number | undefined;
  /** Reason code for a failure. Never contains response text. */
  readonly failureReason: LudwittFailureReason | undefined;
}

export type LudwittFailureReason =
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "CLIENT_ERROR"
  | "SERVER_ERROR"
  | "UNEXPECTED_STATUS";

/**
 * POSTs one event, retrying only where a retry can help.
 *
 * Retry policy:
 *   * network error / timeout → retry
 *   * 5xx                     → retry
 *   * 4xx                     → NEVER retry. A 4xx is a contract or credential
 *                               error; repeating it just multiplies the failure.
 *   * 202                     → delivered
 *   * any other 2xx/3xx       → not delivered, not retried
 *
 * Never throws. A platform outage must not break a learner's flow, so every
 * failure is returned as data.
 */
export async function postLudwittEvent(
  payload: LudwittEventPayload,
  config: LudwittTransportConfig,
): Promise<LudwittDeliveryResult> {
  const delays = config.retryDelaysMs ?? LUDWITT_RETRY_DELAYS_MS;
  const timeoutMs = config.timeoutMs ?? LUDWITT_TIMEOUT_MS;
  const doFetch = config.fetchImpl ?? fetch;
  const url = buildUrl(config.apiBase, config.appId);

  const maxAttempts = delays.length + 1;
  let attemptCount = 0;
  let lastHttpStatus: number | undefined;
  let failureReason: LudwittFailureReason | undefined;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    attemptCount += 1;

    let response: Response;
    try {
      response = await doFetch(url, {
        method: "POST",
        headers: {
          // Attached server-side, from the validated environment. This header is
          // never logged and never leaves the server.
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      failureReason = isTimeout(error) ? "TIMEOUT" : "NETWORK_ERROR";
      lastHttpStatus = undefined;

      if (attempt < maxAttempts - 1) {
        await sleep(delays[attempt] ?? 0);
        continue;
      }
      break;
    }

    lastHttpStatus = response.status;

    if (response.status === LUDWITT_EVENT_ACCEPTED_STATUS) {
      return {
        delivered: true,
        attemptCount,
        lastHttpStatus,
        failureReason: undefined,
      };
    }

    if (response.status >= 500) {
      failureReason = "SERVER_ERROR";
      if (attempt < maxAttempts - 1) {
        await sleep(delays[attempt] ?? 0);
        continue;
      }
      break;
    }

    if (response.status >= 400) {
      // A 4xx will not become a 2xx by asking again. Stop immediately.
      failureReason = "CLIENT_ERROR";
      break;
    }

    // A 2xx that is not 202, or a 3xx: the platform did not accept the event,
    // and repeating an accepted-looking request is not useful.
    failureReason = "UNEXPECTED_STATUS";
    break;
  }

  return { delivered: false, attemptCount, lastHttpStatus, failureReason };
}

function buildUrl(apiBase: string, appId: string): string {
  return `${apiBase.replace(/\/+$/, "")}/apps/${encodeURIComponent(appId)}/events`;
}

function isTimeout(error: unknown): boolean {
  return (
    error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
