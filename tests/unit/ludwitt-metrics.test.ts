import { describe, expect, it, vi } from "vitest";

import { fetchLudwittMetrics, LudwittMetricsError } from "@/lib/ludwitt/metrics";

/**
 * Metrics client.
 *
 * These numbers become submission evidence, so the client is strict: a malformed
 * response is an error, never a silently-zeroed reading.
 */

const APP_ID = "11111111-1111-4111-8111-111111111111";
const API_KEY = "test-api-key-not-a-real-credential";
const SANDBOX = "https://sandbox.api.ludwitt.hult/v1";

const jsonResponse = (body: unknown, status = 200) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  ) as unknown as typeof fetch;

describe("fetchLudwittMetrics — request", () => {
  it("calls the documented metrics endpoint for the configured app", async () => {
    const fetchImpl = jsonResponse({ unique_users: 0, qualified_users: 0 });
    await fetchLudwittMetrics({ fetchImpl });

    const [url, init] = vi.mocked(fetchImpl).mock.calls[0]!;

    expect(url).toBe(`${SANDBOX}/apps/${APP_ID}/metrics`);
    expect(init?.method).toBe("GET");
  });

  it("sends the Bearer API key server-side", async () => {
    const fetchImpl = jsonResponse({ unique_users: 1, qualified_users: 1 });
    await fetchLudwittMetrics({ fetchImpl });

    const [, init] = vi.mocked(fetchImpl).mock.calls[0]!;
    const headers = init?.headers as Record<string, string>;

    expect(headers["Authorization"]).toBe(`Bearer ${API_KEY}`);
  });

  it("percent-encodes as_of into the query string", async () => {
    const fetchImpl = jsonResponse({ unique_users: 5, qualified_users: 2 });
    await fetchLudwittMetrics({ asOf: "2026-08-19T12:00:00Z", fetchImpl });

    const [url] = vi.mocked(fetchImpl).mock.calls[0]!;

    expect(String(url)).toBe(
      `${SANDBOX}/apps/${APP_ID}/metrics?as_of=2026-08-19T12%3A00%3A00Z`,
    );
  });

  it("omits the query string entirely when as_of is not given", async () => {
    const fetchImpl = jsonResponse({ unique_users: 0, qualified_users: 0 });
    await fetchLudwittMetrics({ fetchImpl });

    expect(String(vi.mocked(fetchImpl).mock.calls[0]![0])).not.toContain("?");
  });
});

describe("fetchLudwittMetrics — valid responses", () => {
  it("accepts integer counts", async () => {
    const fetchImpl = jsonResponse({ unique_users: 27, qualified_users: 25 });
    const metrics = await fetchLudwittMetrics({ fetchImpl });

    expect(metrics).toEqual({ unique_users: 27, qualified_users: 25 });
  });

  it("accepts zeroes", async () => {
    const fetchImpl = jsonResponse({ unique_users: 0, qualified_users: 0 });
    const metrics = await fetchLudwittMetrics({ fetchImpl });

    expect(metrics).toEqual({ unique_users: 0, qualified_users: 0 });
  });
});

describe("fetchLudwittMetrics — malformed responses are rejected, not coerced", () => {
  it.each([
    ["a float count", { unique_users: 1.5, qualified_users: 0 }],
    ["a numeric string", { unique_users: "27", qualified_users: 25 }],
    ["a missing field", { unique_users: 27 }],
    ["a null count", { unique_users: null, qualified_users: 0 }],
    ["an empty object", {}],
    ["an array", []],
    ["a bare number", 27],
  ])("rejects %s", async (_label, body) => {
    const fetchImpl = jsonResponse(body);

    await expect(fetchLudwittMetrics({ fetchImpl })).rejects.toThrow(
      LudwittMetricsError,
    );
  });

  it("reports MALFORMED_RESPONSE for invalid JSON", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("not json at all", { status: 200 }),
    ) as unknown as typeof fetch;

    await expect(fetchLudwittMetrics({ fetchImpl })).rejects.toMatchObject({
      reason: "MALFORMED_RESPONSE",
    });
  });
});

describe("fetchLudwittMetrics — failures", () => {
  it.each([401, 403, 404, 500])("raises on HTTP %i", async (status) => {
    const fetchImpl = jsonResponse({ error: "nope" }, status);

    await expect(fetchLudwittMetrics({ fetchImpl })).rejects.toMatchObject({
      reason: "HTTP_ERROR",
      httpStatus: status,
    });
  });

  it("raises NETWORK_ERROR without leaking the request URL", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError(`fetch failed for ${SANDBOX}/apps/${APP_ID}/metrics`);
    }) as unknown as typeof fetch;

    const error = await fetchLudwittMetrics({ fetchImpl }).catch((e) => e);

    expect(error).toBeInstanceOf(LudwittMetricsError);
    expect(error.reason).toBe("NETWORK_ERROR");
    expect(error.message).not.toContain(APP_ID);
  });

  it("never includes the API key in an error message", async () => {
    const fetchImpl = jsonResponse({ error: "unauthorized" }, 401);
    const error = await fetchLudwittMetrics({ fetchImpl }).catch((e) => e);

    expect(String(error.message)).not.toContain(API_KEY);
  });
});
