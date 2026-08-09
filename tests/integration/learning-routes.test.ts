import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TEST_ENV } from "../setup";
import { disconnectTestDb, resetDatabase, testDb } from "../support/db";
import { seedTestContent } from "../support/seed-content";

/**
 * The learning routes, exercised as a browser would.
 *
 * The point of this file is the AUTHORIZATION BOUNDARY: what a client can and
 * cannot assert. Every identity-shaped field a request might try to supply is
 * tested here for being ignored or refused.
 */
/** Typed with its parameter so call arguments can be inspected. */
const sendLudwittEvent = vi.fn(async (_input: LudwittEventCall) => ({
  recordId: "00000000-0000-4000-8000-000000000000",
  delivered: true,
  attemptCount: 1,
  lastHttpStatus: 202,
}));

interface LudwittEventCall {
  event: string;
  userId: string;
  sessionId: string;
  metadata?: Record<string, unknown>;
}

vi.mock("@/lib/ludwitt/client", () => ({
  sendLudwittEvent,
  LudwittEventContractError: class extends Error {},
}));

const { GET: launchRoute } = await import("@/app/launch/route");
const { POST: openRoute } = await import("@/app/api/labs/[slug]/open/route");
const { POST: submitRoute } = await import(
  "@/app/api/labs/[slug]/scenarios/[scenarioSlug]/submit/route"
);
const { POST: reflectionRoute } = await import(
  "@/app/api/labs/[slug]/reflection/route"
);
const { POST: completeRoute } = await import("@/app/api/labs/[slug]/complete/route");
const { GET: progressRoute } = await import("@/app/api/progress/route");
const { SESSION_COOKIE_NAME } = await import("@/lib/session/session");

const ORIGIN = "http://localhost:3000";
const LEARNER_A = "22222222-2222-4222-8222-222222222222";
const LEARNER_B = "33333333-3333-4333-8333-333333333333";

const BUDGET_SUBMISSION = {
  allocations: {
    housing: 115_000,
    utilities: 16_500,
    groceries: 40_000,
    transportation: 20_000,
    insurance: 14_000,
    entertainment: 8_000,
    emergency_savings: 15_000,
    debt_repayment: 10_000,
    discretionary: 5_000,
  },
};

async function cookieFor(sub = LEARNER_A, email = "a@example.com"): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    sub,
    email,
    app_id: TEST_ENV.LUDWITT_APP_ID,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  })
    .setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode(TEST_ENV.LUDWITT_JWT_SECRET));

  const response = await launchRoute(
    new NextRequest(`${ORIGIN}/launch?token=${encodeURIComponent(token)}`),
  );
  return response.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
}

function request(
  path: string,
  {
    cookie,
    origin = ORIGIN,
    body,
    method = "POST",
  }: {
    cookie?: string;
    origin?: string | null;
    body?: unknown;
    method?: string;
  } = {},
): NextRequest {
  const headers = new Headers();
  if (origin !== null) headers.set("origin", origin);
  if (body !== undefined) headers.set("content-type", "application/json");

  const nextRequest = new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  if (cookie) nextRequest.cookies.set(SESSION_COOKIE_NAME, cookie);
  return nextRequest;
}

const params = <T extends Record<string, string>>(value: T) => ({
  params: Promise.resolve(value),
});

beforeEach(async () => {
  await resetDatabase();
  await seedTestContent();
  sendLudwittEvent.mockClear();
});

afterAll(disconnectTestDb);

// ---------------------------------------------------------------------------

describe("every learning route requires a live session", () => {
  const cases = [
    ["open", () => openRoute(request("/api/labs/build-a-budget/open"), params({ slug: "build-a-budget" }))],
    [
      "submit",
      () =>
        submitRoute(
          request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
            body: { response: BUDGET_SUBMISSION },
          }),
          params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
        ),
    ],
    [
      "reflection",
      () =>
        reflectionRoute(
          request("/api/labs/build-a-budget/reflection", { body: { response: "x" } }),
          params({ slug: "build-a-budget" }),
        ),
    ],
    ["complete", () => completeRoute(request("/api/labs/build-a-budget/complete"), params({ slug: "build-a-budget" }))],
  ] as const;

  it.each(cases)("%s refuses an unauthenticated request", async (_name, call) => {
    const response = await call();

    expect(response.status).toBe(401);
    expect(await testDb.attempt.count()).toBe(0);
    expect(sendLudwittEvent).not.toHaveBeenCalled();
  });

  it("progress refuses an unauthenticated request", async () => {
    const response = await progressRoute(request("/api/progress", { method: "GET" }));
    expect(response.status).toBe(401);
  });

  it("returns the learner-safe message, not a technical one", async () => {
    const response = await openRoute(
      request("/api/labs/build-a-budget/open"),
      params({ slug: "build-a-budget" }),
    );

    expect(await response.json()).toEqual({
      error: "Launch FinLearnersLab from Ludwitt/Hult.",
    });
  });
});

describe("state-changing routes refuse a cross-site request", () => {
  it.each([
    ["a foreign origin", "https://evil.example.com"],
    ["no origin header", null],
  ])("submit refuses %s", async (_label, origin) => {
    const cookie = await cookieFor();

    const response = await submitRoute(
      request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
        cookie,
        origin,
        body: { response: BUDGET_SUBMISSION },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
    );

    expect(response.status).toBe(403);
    expect(await testDb.attempt.count()).toBe(0);
  });
});

// ---------------------------------------------------------------------------

describe("the browser cannot assert identity", () => {
  it("ignores a forged userId, sessionId, and appId in the body", async () => {
    const cookie = await cookieFor();
    const session = await testDb.learningSession.findFirstOrThrow();

    const response = await submitRoute(
      request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
        cookie,
        body: {
          response: BUDGET_SUBMISSION,
          userId: "99999999-9999-4999-8999-999999999999",
          learningSessionId: "44444444-4444-4444-8444-444444444444",
          app_id: "55555555-5555-4555-8555-555555555555",
          event: "lesson_completed",
        },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
    );

    expect(response.status).toBe(200);

    // Everything authoritative came from the cookie.
    const attempt = await testDb.attempt.findFirstOrThrow();
    expect(attempt.learningSessionId).toBe(session.id);
    expect(attempt.userId).toBe(session.userId);

    expect(sendLudwittEvent).toHaveBeenCalledWith({
      event: "quiz_submitted",
      userId: LEARNER_A,
      sessionId: session.id,
      metadata: {
        lab_id: "build-a-budget",
        scenario_id: "monthly-allocation",
        attempt: 1,
      },
    });
  });

  it("refuses a forged result smuggled into the answer", async () => {
    const cookie = await cookieFor();

    const response = await submitRoute(
      request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
        cookie,
        body: {
          response: { ...BUDGET_SUBMISSION, result: { headline: "Perfect" } },
        },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
    );

    expect(response.status).toBe(400);
    expect(await testDb.attempt.count()).toBe(0);
  });

  it("refuses a forged completion", async () => {
    const cookie = await cookieFor();

    // No attempts, no reflection — a client claiming completion gets refused.
    const response = await completeRoute(
      request("/api/labs/build-a-budget/complete", {
        cookie,
        body: { completed: true, completedAt: new Date().toISOString() },
      }),
      params({ slug: "build-a-budget" }),
    );

    expect(response.status).toBe(409);
    expect(sendLudwittEvent).not.toHaveBeenCalled();

    const progress = await testDb.labProgress.findFirst();
    expect(progress?.completedAt ?? null).toBeNull();
  });

  it("does not let one learner act on another's behalf", async () => {
    const cookieA = await cookieFor(LEARNER_A, "a@example.com");
    await cookieFor(LEARNER_B, "b@example.com");

    await submitRoute(
      request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
        cookie: cookieA,
        body: { response: BUDGET_SUBMISSION },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
    );

    const identityA = await testDb.ludwittIdentity.findUniqueOrThrow({
      where: { ludwittUserId: LEARNER_A },
    });
    const identityB = await testDb.ludwittIdentity.findUniqueOrThrow({
      where: { ludwittUserId: LEARNER_B },
    });

    expect(await testDb.attempt.count({ where: { userId: identityA.userId } })).toBe(1);
    expect(await testDb.attempt.count({ where: { userId: identityB.userId } })).toBe(0);
  });

  it("refuses a revoked session", async () => {
    const cookie = await cookieFor();
    await testDb.learningSession.updateMany({ data: { revokedAt: new Date() } });

    const response = await submitRoute(
      request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
        cookie,
        body: { response: BUDGET_SUBMISSION },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
    );

    expect(response.status).toBe(401);
    expect(await testDb.attempt.count()).toBe(0);
  });
});

// ---------------------------------------------------------------------------

describe("the happy path, through the routes", () => {
  it("runs the whole loop and reports progress", async () => {
    const cookie = await cookieFor();

    const opened = await openRoute(
      request("/api/labs/build-a-budget/open", { cookie }),
      params({ slug: "build-a-budget" }),
    );
    expect(opened.status).toBe(200);

    const submitted = await submitRoute(
      request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
        cookie,
        body: { response: BUDGET_SUBMISSION },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
    );
    expect(submitted.status).toBe(200);

    const submittedBody = (await submitted.json()) as {
      attemptNumber: number;
      result: { summary: string; figures: unknown[]; assumptions: unknown[] };
    };
    expect(submittedBody.attemptNumber).toBe(1);
    expect(submittedBody.result.summary).toContain("$2,435.00");
    expect(submittedBody.result.assumptions.length).toBeGreaterThan(0);

    const reflected = await reflectionRoute(
      request("/api/labs/build-a-budget/reflection", {
        cookie,
        body: { response: "I traded entertainment for savings." },
      }),
      params({ slug: "build-a-budget" }),
    );
    expect(reflected.status).toBe(200);

    const completed = await completeRoute(
      request("/api/labs/build-a-budget/complete", { cookie }),
      params({ slug: "build-a-budget" }),
    );
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({ newlyCompleted: true });

    const progress = await progressRoute(
      request("/api/progress", { cookie, method: "GET" }),
    );
    const progressBody = (await progress.json()) as {
      totals: { completed: number; completionPercent: number };
    };

    expect(progressBody.totals.completed).toBe(1);
    expect(progressBody.totals.completionPercent).toBe(25);
  });

  it("completing twice through the route sends one lesson_completed", async () => {
    const cookie = await cookieFor();

    await submitRoute(
      request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
        cookie,
        body: { response: BUDGET_SUBMISSION },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
    );
    await reflectionRoute(
      request("/api/labs/build-a-budget/reflection", {
        cookie,
        body: { response: "Done." },
      }),
      params({ slug: "build-a-budget" }),
    );

    const first = await completeRoute(
      request("/api/labs/build-a-budget/complete", { cookie }),
      params({ slug: "build-a-budget" }),
    );
    const second = await completeRoute(
      request("/api/labs/build-a-budget/complete", { cookie }),
      params({ slug: "build-a-budget" }),
    );

    expect(await first.json()).toMatchObject({ newlyCompleted: true });
    expect(await second.json()).toMatchObject({ newlyCompleted: false });

    const completions = sendLudwittEvent.mock.calls.filter(
      ([input]) => input.event === "lesson_completed",
    );
    expect(completions).toHaveLength(1);
  });

  it("opening twice sends one lesson_started", async () => {
    const cookie = await cookieFor();
    const session = await testDb.learningSession.findFirstOrThrow();

    await openRoute(
      request("/api/labs/build-a-budget/open", { cookie }),
      params({ slug: "build-a-budget" }),
    );

    // The real client records delivery; the mock does not, so stand one in.
    await testDb.ludwittEventRecord.create({
      data: {
        learningSessionId: session.id,
        eventType: "lesson_started",
        metadata: { lab_id: "build-a-budget" },
        deliveryStatus: "DELIVERED",
        attemptCount: 1,
        lastHttpStatus: 202,
      },
    });

    await openRoute(
      request("/api/labs/build-a-budget/open", { cookie }),
      params({ slug: "build-a-budget" }),
    );

    const starts = sendLudwittEvent.mock.calls.filter(
      ([input]) => input.event === "lesson_started",
    );
    expect(starts).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------

describe("responses never leak secrets or other learners' data", () => {
  it("returns no credential, app id, or platform host in any response", async () => {
    const cookie = await cookieFor();

    const responses = await Promise.all([
      openRoute(request("/api/labs/build-a-budget/open", { cookie }), params({ slug: "build-a-budget" })),
      submitRoute(
        request("/api/labs/build-a-budget/scenarios/monthly-allocation/submit", {
          cookie,
          body: { response: BUDGET_SUBMISSION },
        }),
        params({ slug: "build-a-budget", scenarioSlug: "monthly-allocation" }),
      ),
      progressRoute(request("/api/progress", { cookie, method: "GET" })),
    ]);

    for (const response of responses) {
      const body = JSON.stringify(await response.json());

      expect(body).not.toContain(TEST_ENV.LUDWITT_API_KEY);
      expect(body).not.toContain(TEST_ENV.LUDWITT_JWT_SECRET);
      expect(body).not.toContain(TEST_ENV.LUDWITT_APP_ID);
      expect(body).not.toContain("ludwitt.hult");
      expect(body).not.toContain("Bearer");
      expect(body).not.toMatch(/eyJ[A-Za-z0-9_-]+\./);
    }
  });

  it("returns no learner email in the progress payload", async () => {
    const cookie = await cookieFor(LEARNER_A, "private-address@example.com");

    const response = await progressRoute(
      request("/api/progress", { cookie, method: "GET" }),
    );

    expect(JSON.stringify(await response.json())).not.toContain(
      "private-address@example.com",
    );
  });

  it("does not echo the reflection text back in a validation error", async () => {
    const cookie = await cookieFor();

    const response = await reflectionRoute(
      request("/api/labs/build-a-budget/reflection", {
        cookie,
        body: { response: "" },
      }),
      params({ slug: "build-a-budget" }),
    );

    expect(response.status).toBe(400);
    const body = JSON.stringify(await response.json());
    expect(body).toContain("response");
  });

  it("hides a seeding failure behind a generic message", async () => {
    const cookie = await cookieFor();
    // Remove the seeded content, leaving authored content with no rows.
    await testDb.scenario.deleteMany();
    await testDb.lab.deleteMany();

    const response = await openRoute(
      request("/api/labs/build-a-budget/open", { cookie }),
      params({ slug: "build-a-budget" }),
    );

    expect(response.status).toBe(500);
    const body = JSON.stringify(await response.json());
    expect(body).not.toContain("seed");
    expect(body).not.toContain("CONTENT_NOT_SEEDED");
  });
});

describe("unknown content", () => {
  it("returns 404 for an unknown lab", async () => {
    const cookie = await cookieFor();

    const response = await openRoute(
      request("/api/labs/no-such-lab/open", { cookie }),
      params({ slug: "no-such-lab" }),
    );

    expect(response.status).toBe(404);
  });

  it("returns 404 for a scenario in the wrong lab", async () => {
    const cookie = await cookieFor();

    const response = await submitRoute(
      request("/api/labs/build-a-budget/scenarios/repayment-plan/submit", {
        cookie,
        body: { response: { monthlyPaymentCents: 20_000 } },
      }),
      params({ slug: "build-a-budget", scenarioSlug: "repayment-plan" }),
    );

    expect(response.status).toBe(404);
  });
});
