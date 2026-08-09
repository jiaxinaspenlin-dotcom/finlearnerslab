import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The development launcher route, under real environment conditions.
 *
 * `src/lib/env.ts` validates `process.env` once at module load, so each case
 * here resets the module registry and re-imports the route with a different
 * environment. That is the only way to test the production guard honestly —
 * mocking the env module would test the mock rather than the guard.
 */

const ORIGIN = "http://localhost:3000";

async function loadRoute() {
  vi.resetModules();
  return import("@/app/api/dev/launch/route");
}

const request = (path = "/api/dev/launch") =>
  new NextRequest(`${ORIGIN}${path}`);

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the development launcher when enabled", () => {
  it("redirects into the real /launch route with a token", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "true");

    const { GET } = await loadRoute();
    const response = await GET(request());

    expect(response.status).toBe(303);

    const location = new URL(response.headers.get("location") ?? "", ORIGIN);
    expect(location.pathname).toBe("/launch");
    expect(location.searchParams.get("token")).toBeTruthy();
  });

  it("mints a token the real launch route accepts", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "true");

    const { GET } = await loadRoute();
    const response = await GET(request());
    const token = new URL(
      response.headers.get("location") ?? "",
      ORIGIN,
    ).searchParams.get("token");

    const { verifyLaunchToken } = await import("@/lib/ludwitt/jwt");
    const { env } = await import("@/lib/env");

    const verification = await verifyLaunchToken(token, {
      jwtSecret: env.ludwitt.jwtSecret,
      expectedAppId: env.ludwitt.appId,
    });

    expect(verification.ok).toBe(true);
  });

  it("uses a reserved example.com address, never a real one", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "true");

    const { GET } = await loadRoute();
    const response = await GET(request());
    const token = new URL(
      response.headers.get("location") ?? "",
      ORIGIN,
    ).searchParams.get("token");

    const payload = JSON.parse(
      Buffer.from(String(token).split(".")[1] ?? "", "base64url").toString(),
    );

    expect(payload.email).toMatch(/@example\.com$/);
  });

  it("gives distinct synthetic learners for distinct labels", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "true");

    const { GET } = await loadRoute();

    const subFor = async (path: string) => {
      const response = await GET(request(path));
      const token = new URL(
        response.headers.get("location") ?? "",
        ORIGIN,
      ).searchParams.get("token");
      return JSON.parse(
        Buffer.from(String(token).split(".")[1] ?? "", "base64url").toString(),
      ).sub;
    };

    expect(await subFor("/api/dev/launch?learner=a")).not.toBe(
      await subFor("/api/dev/launch?learner=b"),
    );
  });

  it("ignores a malformed learner label rather than trusting it", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "true");

    const { GET } = await loadRoute();
    const response = await GET(
      request("/api/dev/launch?learner=../../etc/passwd"),
    );

    const token = new URL(
      response.headers.get("location") ?? "",
      ORIGIN,
    ).searchParams.get("token");
    const payload = JSON.parse(
      Buffer.from(String(token).split(".")[1] ?? "", "base64url").toString(),
    );

    expect(payload.email).toBe("finlearnerslab-dev-a@example.com");
  });
});

describe("the development launcher when the flag is off", () => {
  it("returns 404, as though the route did not exist", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "false");

    const { GET } = await loadRoute();
    const response = await GET(request());

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
  });

  it("returns an empty body, revealing nothing", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "false");

    const { GET } = await loadRoute();
    const response = await GET(request());

    expect(await response.text()).toBe("");
  });
});

describe("the development launcher in production", () => {
  it("returns 404 when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "false");

    const { GET } = await loadRoute();
    const response = await GET(request());

    expect(response.status).toBe(404);
  });

  it("cannot even be loaded with the flag enabled in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_LAUNCH", "true");

    // The environment validator refuses to produce a configuration at all, so
    // importing the route throws before any handler can run. The launcher is
    // unreachable in production twice over.
    await expect(loadRoute()).rejects.toThrow(
      /ENABLE_DEV_LAUNCH must be "false" when NODE_ENV is "production"/,
    );
  });
});
