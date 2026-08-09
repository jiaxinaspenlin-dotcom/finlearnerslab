import { describe, expect, it, vi } from "vitest";

import { postLudwittEvent } from "@/lib/ludwitt/transport";
import {
  buildEventsUrl,
  buildMetricsUrl,
  ludwittEventPayloadSchema,
  LUDWITT_EVENTS,
} from "@/lib/ludwitt/types";

/**
 * HTTP behaviour of the Ludwitt event client.
 *
 * Every test supplies an explicit `fetchImpl`; global `fetch` is disabled in
 * `tests/setup.ts`, so nothing here can reach the network even by mistake.
 */

const APP_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";
const API_KEY = "test-api-key-not-a-real-credential";
const SANDBOX = "https://sandbox.api.ludwitt.hult/v1";
const PRODUCTION = "https://api.ludwitt.hult/v1";

const PAYLOAD = {
  event: "quiz_submitted" as const,
  user_id: USER_ID,
  session_id: SESSION_ID,
  metadata: { lab_id: "build-a-budget", scenario_id: "monthly-allocation", attempt: 1 },
};

/** No real backoff — the retry policy is under test, not the clock. */
const config = (fetchImpl: typeof fetch, apiBase = SANDBOX) => ({
  apiBase,
  appId: APP_ID,
  apiKey: API_KEY,
  fetchImpl,
  retryDelaysMs: [0, 0],
});

const respondWith = (status: number) =>
  vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch;

describe("endpoint construction", () => {
  it("builds the documented events endpoint", () => {
    expect(buildEventsUrl(SANDBOX, APP_ID)).toBe(
      `https://sandbox.api.ludwitt.hult/v1/apps/${APP_ID}/events`,
    );
  });

  it("builds the documented metrics endpoint", () => {
    expect(buildMetricsUrl(PRODUCTION, APP_ID)).toBe(
      `https://api.ludwitt.hult/v1/apps/${APP_ID}/metrics`,
    );
  });

  it("percent-encodes an ISO-8601 as_of timestamp", () => {
    const url = buildMetricsUrl(PRODUCTION, APP_ID, "2026-08-19T12:00:00Z");

    expect(url).toContain("as_of=2026-08-19T12%3A00%3A00Z");
    // The colons must not survive raw into the query string.
    expect(url.split("?")[1]).not.toContain(":");
  });

  it("tolerates a trailing slash on the configured base", () => {
    expect(buildEventsUrl(`${SANDBOX}/`, APP_ID)).toBe(
      buildEventsUrl(SANDBOX, APP_ID),
    );
  });

  it("a sandbox base can never produce a production endpoint", () => {
    const url = buildEventsUrl(SANDBOX, APP_ID);

    expect(url.startsWith("https://sandbox.api.ludwitt.hult/v1/")).toBe(true);
    expect(url).not.toContain("//api.ludwitt.hult");
  });
});

describe("payload schema", () => {
  it.each(LUDWITT_EVENTS)("accepts the supported event %s", (event) => {
    const parsed = ludwittEventPayloadSchema.safeParse({
      event,
      user_id: USER_ID,
      session_id: SESSION_ID,
    });
    expect(parsed.success).toBe(true);
  });

  it("requires event, user_id, and session_id", () => {
    expect(ludwittEventPayloadSchema.safeParse({ event: "quiz_submitted" }).success)
      .toBe(false);
  });

  it("treats metadata as optional", () => {
    const parsed = ludwittEventPayloadSchema.safeParse({
      event: "lesson_started",
      user_id: USER_ID,
      session_id: SESSION_ID,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.metadata).toBeUndefined();
  });

  it.each(["lab_opened", "decision_submitted", "LESSON_STARTED", "heartbeat", ""])(
    "rejects the unsupported event name %j",
    (event) => {
      const parsed = ludwittEventPayloadSchema.safeParse({
        event,
        user_id: USER_ID,
        session_id: SESSION_ID,
      });
      expect(parsed.success).toBe(false);
    },
  );

  it("accepts the platform's identifier format for user_id", () => {
    // `user_id` is the platform's learner id (the JWT `sub`), which is not a UUID.
    expect(
      ludwittEventPayloadSchema.safeParse({
        event: "quiz_submitted",
        user_id: "le_341a97f778fba1030b0466",
        session_id: SESSION_ID,
      }).success,
    ).toBe(true);
  });

  it("rejects a malformed user_id", () => {
    expect(
      ludwittEventPayloadSchema.safeParse({
        event: "quiz_submitted",
        user_id: "not a valid id",
        session_id: SESSION_ID,
      }).success,
    ).toBe(false);
  });

  it("still requires session_id to be a UUID, because FinLearnersLab issues it", () => {
    expect(
      ludwittEventPayloadSchema.safeParse({
        event: "quiz_submitted",
        user_id: USER_ID,
        session_id: "le_not_a_uuid_at_all",
      }).success,
    ).toBe(false);
  });
});

describe("postLudwittEvent — request shape", () => {
  it("POSTs the exact payload to the exact endpoint", async () => {
    const fetchMock = respondWith(202);
    await postLudwittEvent(PAYLOAD, config(fetchMock));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetchMock).mock.calls[0]!;

    expect(url).toBe(`${SANDBOX}/apps/${APP_ID}/events`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(PAYLOAD);
  });

  it("attaches the Bearer API key server-side", async () => {
    const fetchMock = respondWith(202);
    await postLudwittEvent(PAYLOAD, config(fetchMock));

    const [, init] = vi.mocked(fetchMock).mock.calls[0]!;
    const headers = init?.headers as Record<string, string>;

    expect(headers["Authorization"]).toBe(`Bearer ${API_KEY}`);
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("sets an abort signal so a hung platform cannot hang the learner", async () => {
    const fetchMock = respondWith(202);
    await postLudwittEvent(PAYLOAD, config(fetchMock));

    const [, init] = vi.mocked(fetchMock).mock.calls[0]!;
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("targets production only when configured with the production base", async () => {
    const fetchMock = respondWith(202);
    await postLudwittEvent(PAYLOAD, config(fetchMock, PRODUCTION));

    const [url] = vi.mocked(fetchMock).mock.calls[0]!;
    expect(url).toBe(`${PRODUCTION}/apps/${APP_ID}/events`);
  });
});

describe("postLudwittEvent — status handling", () => {
  it("treats HTTP 202 as delivered", async () => {
    const result = await postLudwittEvent(PAYLOAD, config(respondWith(202)));

    expect(result).toEqual({
      delivered: true,
      attemptCount: 1,
      lastHttpStatus: 202,
      failureReason: undefined,
    });
  });

  it.each([200, 201, 204, 302])(
    "treats HTTP %i as NOT delivered — only 202 counts",
    async (status) => {
      const fetchMock = respondWith(status);
      const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

      expect(result.delivered).toBe(false);
      expect(result.lastHttpStatus).toBe(status);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );
});

describe("postLudwittEvent — retry policy", () => {
  it.each([400, 401, 403, 404, 422, 429])(
    "never retries HTTP %i",
    async (status) => {
      const fetchMock = respondWith(status);
      const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(result.delivered).toBe(false);
      expect(result.attemptCount).toBe(1);
      expect(result.lastHttpStatus).toBe(status);
      expect(result.failureReason).toBe("CLIENT_ERROR");
    },
  );

  it.each([500, 502, 503])(
    "retries HTTP %i twice, then reports failure",
    async (status) => {
      const fetchMock = respondWith(status);
      const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(result.delivered).toBe(false);
      expect(result.attemptCount).toBe(3);
      expect(result.lastHttpStatus).toBe(status);
      expect(result.failureReason).toBe("SERVER_ERROR");
    },
  );

  it("stops as soon as a retry succeeds", async () => {
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      return new Response(null, { status: call === 1 ? 503 : 202 });
    }) as unknown as typeof fetch;

    const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.delivered).toBe(true);
    expect(result.attemptCount).toBe(2);
  });

  it("retries a network failure and never throws", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.delivered).toBe(false);
    expect(result.attemptCount).toBe(3);
    expect(result.lastHttpStatus).toBeUndefined();
    expect(result.failureReason).toBe("NETWORK_ERROR");
  });

  it("recovers when the network returns mid-retry", async () => {
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call += 1;
      if (call === 1) throw new TypeError("fetch failed");
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;

    const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

    expect(result.delivered).toBe(true);
    expect(result.attemptCount).toBe(2);
  });

  it("classifies a timeout distinctly from a generic network error", async () => {
    const fetchMock = vi.fn(async () => {
      throw new DOMException("The operation timed out", "TimeoutError");
    }) as unknown as typeof fetch;

    const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

    expect(result.failureReason).toBe("TIMEOUT");
    expect(result.delivered).toBe(false);
  });

  it("makes at most three attempts in total", async () => {
    const fetchMock = respondWith(500);
    const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

    expect(result.attemptCount).toBeLessThanOrEqual(3);
  });
});

describe("postLudwittEvent — credentials never leak into results", () => {
  it("returns no API key in the delivery result", async () => {
    const result = await postLudwittEvent(PAYLOAD, config(respondWith(401)));

    expect(JSON.stringify(result)).not.toContain(API_KEY);
    expect(JSON.stringify(result)).not.toContain("Bearer");
  });

  it("returns no response body text", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ secret_echo: API_KEY }), { status: 400 }),
    ) as unknown as typeof fetch;

    const result = await postLudwittEvent(PAYLOAD, config(fetchMock));

    expect(JSON.stringify(result)).not.toContain(API_KEY);
  });
});
