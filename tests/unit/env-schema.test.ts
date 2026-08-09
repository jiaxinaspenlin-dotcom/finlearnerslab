import { describe, expect, it } from "vitest";

import {
  EnvironmentError,
  parseServerEnv,
  type EnvSource,
} from "@/lib/env-schema";

const VALID: EnvSource = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://user@localhost:5432/finlearnerslab_dev?schema=public",
  LUDWITT_ENV: "sandbox",
  LUDWITT_APP_ID: "11111111-1111-4111-8111-111111111111",
  LUDWITT_API_KEY: "synthetic-api-key",
  LUDWITT_JWT_SECRET: "synthetic-jwt-secret-value",
  LUDWITT_SANDBOX_API_BASE: "https://sandbox.api.ludwitt.hult/v1",
  LUDWITT_PRODUCTION_API_BASE: "https://api.ludwitt.hult/v1",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  ENABLE_DEV_LAUNCH: "false",
};

function withEnv(overrides: EnvSource): EnvSource {
  return { ...VALID, ...overrides };
}

describe("parseServerEnv — valid configuration", () => {
  it("accepts a complete sandbox configuration", () => {
    const env = parseServerEnv(VALID);

    expect(env.ludwitt.environment).toBe("sandbox");
    expect(env.enableDevLaunch).toBe(false);
    expect(env.isProduction).toBe(false);
  });

  it("treats whitespace-only values as absent", () => {
    expect(() => parseServerEnv(withEnv({ LUDWITT_API_KEY: "   " }))).toThrow(
      EnvironmentError,
    );
  });

  it("strips trailing slashes from resolved URLs", () => {
    const env = parseServerEnv(
      withEnv({
        LUDWITT_SANDBOX_API_BASE: "https://sandbox.api.ludwitt.hult/v1/",
        NEXT_PUBLIC_APP_URL: "https://finlearnerslab.example.com/",
      }),
    );

    expect(env.ludwitt.apiBase).toBe("https://sandbox.api.ludwitt.hult/v1");
    expect(env.appUrl).toBe("https://finlearnerslab.example.com");
  });

  it("returns a frozen configuration object", () => {
    const env = parseServerEnv(VALID);
    expect(Object.isFrozen(env)).toBe(true);
    expect(Object.isFrozen(env.ludwitt)).toBe(true);
  });
});

describe("parseServerEnv — Ludwitt environment selection", () => {
  it("targets the sandbox API when LUDWITT_ENV is sandbox", () => {
    const env = parseServerEnv(withEnv({ LUDWITT_ENV: "sandbox" }));
    expect(env.ludwitt.apiBase).toBe("https://sandbox.api.ludwitt.hult/v1");
  });

  it("targets the production API when LUDWITT_ENV is production", () => {
    const env = parseServerEnv(withEnv({ LUDWITT_ENV: "production" }));
    expect(env.ludwitt.apiBase).toBe("https://api.ludwitt.hult/v1");
  });

  it("never lets a sandbox configuration resolve to the production API", () => {
    const env = parseServerEnv(
      withEnv({ LUDWITT_ENV: "sandbox", NODE_ENV: "production" }),
    );

    // NODE_ENV must not influence which platform we contact.
    expect(env.ludwitt.apiBase).toBe("https://sandbox.api.ludwitt.hult/v1");
    expect(env.ludwitt.apiBase).not.toContain("//api.ludwitt.hult");
  });

  it.each(["", "   ", "staging", "SANDBOX", "Production", "prod", "true", "1"])(
    "fails closed for LUDWITT_ENV=%j",
    (value) => {
      expect(() => parseServerEnv(withEnv({ LUDWITT_ENV: value }))).toThrow(
        EnvironmentError,
      );
    },
  );

  it.each([
    ['double-quoted "production"', '"production"', "production"],
    ["single-quoted 'sandbox'", "'sandbox'", "sandbox"],
  ])("accepts %s, a pasted-.env artefact", (_label, given, expected) => {
    expect(parseServerEnv(withEnv({ LUDWITT_ENV: given })).ludwitt.environment).toBe(
      expected,
    );
  });

  it("trims surrounding whitespace rather than failing on it", () => {
    // `.env` files routinely carry stray spaces; that is an editing artefact,
    // not an intent signal. Trimming is deliberate — casing and spelling are not.
    const env = parseServerEnv(withEnv({ LUDWITT_ENV: " production " }));
    expect(env.ludwitt.environment).toBe("production");
  });

  it("fails closed when LUDWITT_ENV is missing entirely", () => {
    const { LUDWITT_ENV: _omitted, ...rest } = VALID;
    expect(() => parseServerEnv(rest)).toThrow(EnvironmentError);
  });

  it("rejects a non-https Ludwitt API base", () => {
    expect(() =>
      parseServerEnv(
        withEnv({ LUDWITT_SANDBOX_API_BASE: "http://sandbox.api.ludwitt.hult/v1" }),
      ),
    ).toThrow(EnvironmentError);
  });

  it("allows the API bases to be overridden, since the .hult hosts are not public", () => {
    const env = parseServerEnv(
      withEnv({
        LUDWITT_ENV: "production",
        LUDWITT_PRODUCTION_API_BASE: "https://api.ludwitt.example.org/v1",
      }),
    );

    expect(env.ludwitt.apiBase).toBe("https://api.ludwitt.example.org/v1");
  });
});

describe("parseServerEnv — development launcher", () => {
  it("allows the dev launcher outside production", () => {
    const env = parseServerEnv(
      withEnv({ NODE_ENV: "development", ENABLE_DEV_LAUNCH: "true" }),
    );
    expect(env.enableDevLaunch).toBe(true);
  });

  it("refuses to start when the dev launcher is enabled in production", () => {
    expect(() =>
      parseServerEnv(
        withEnv({ NODE_ENV: "production", ENABLE_DEV_LAUNCH: "true" }),
      ),
    ).toThrow(/ENABLE_DEV_LAUNCH must be "false" when NODE_ENV is "production"/);
  });

  it("permits a production build with the dev launcher disabled", () => {
    const env = parseServerEnv(
      withEnv({ NODE_ENV: "production", ENABLE_DEV_LAUNCH: "false" }),
    );
    expect(env.enableDevLaunch).toBe(false);
    expect(env.isProduction).toBe(true);
  });

  it.each(['"false"', "'false'"])(
    "accepts %s, a pasted-.env artefact",
    (given) => {
      // A hosting dashboard takes the raw value, so `.env` quoting arrives
      // literally. For a field whose valid set is exactly {true,false}, stripping
      // the quotes cannot destroy meaning.
      expect(
        parseServerEnv(withEnv({ ENABLE_DEV_LAUNCH: given })).enableDevLaunch,
      ).toBe(false);
    },
  );

  it('accepts "true" quoted, and still honours the production guard', () => {
    expect(
      parseServerEnv(withEnv({ ENABLE_DEV_LAUNCH: '"true"' })).enableDevLaunch,
    ).toBe(true);

    expect(() =>
      parseServerEnv(
        withEnv({ NODE_ENV: "production", ENABLE_DEV_LAUNCH: '"true"' }),
      ),
    ).toThrow(/ENABLE_DEV_LAUNCH must be "false" when NODE_ENV is "production"/);
  });

  it("does not unquote secrets, where a quote could be part of the value", () => {
    // Only the closed-enum settings are unquoted. A credential is taken verbatim.
    expect(
      parseServerEnv(withEnv({ LUDWITT_API_KEY: '"quoted-key"' })).ludwitt.apiKey,
    ).toBe('"quoted-key"');
  });

  it("defaults to disabled when unset", () => {
    const { ENABLE_DEV_LAUNCH: _omitted, ...rest } = VALID;
    expect(parseServerEnv(rest).enableDevLaunch).toBe(false);
  });

  it.each(["1", "yes", "TRUE", "on", "enabled"])(
    "rejects the ambiguous value %j rather than guessing",
    (value) => {
      expect(() =>
        parseServerEnv(withEnv({ ENABLE_DEV_LAUNCH: value })),
      ).toThrow(EnvironmentError);
    },
  );
});

describe("parseServerEnv — required credentials", () => {
  it.each([
    "DATABASE_URL",
    "LUDWITT_APP_ID",
    "LUDWITT_API_KEY",
    "LUDWITT_JWT_SECRET",
    "NEXT_PUBLIC_APP_URL",
  ])("requires %s", (key) => {
    expect(() => parseServerEnv(withEnv({ [key]: undefined }))).toThrow(
      EnvironmentError,
    );
  });

  it("accepts the platform's identifier format for LUDWITT_APP_ID", () => {
    // Ludwitt issues prefixed opaque ids, not UUIDs.
    expect(
      parseServerEnv(withEnv({ LUDWITT_APP_ID: "le_341a97f778fba1030b0466" }))
        .ludwitt.appId,
    ).toBe("le_341a97f778fba1030b0466");

    // A UUID is still valid — the accepted alphabet is a superset.
    expect(parseServerEnv(VALID).ludwitt.appId).toBe(VALID["LUDWITT_APP_ID"]);
  });

  it.each(["short", "has spaces here", "has/slash", "has?query"])(
    "rejects %j as LUDWITT_APP_ID",
    (value) => {
      expect(() =>
        parseServerEnv(withEnv({ LUDWITT_APP_ID: value })),
      ).toThrow(EnvironmentError);
    },
  );

  it("rejects a trivially short JWT secret", () => {
    expect(() => parseServerEnv(withEnv({ LUDWITT_JWT_SECRET: "short" }))).toThrow(
      EnvironmentError,
    );
  });

  it("rejects a DATABASE_URL that is not a Postgres URL", () => {
    expect(() =>
      parseServerEnv(withEnv({ DATABASE_URL: "mysql://user@localhost/finlearnerslab" })),
    ).toThrow(EnvironmentError);
  });

  it("accepts an optional https launcher URL and rejects a plaintext one", () => {
    expect(
      parseServerEnv(
        withEnv({ LUDWITT_LAUNCHER_URL: "https://ludwitt.hult/launcher" }),
      ).ludwitt.launcherUrl,
    ).toBe("https://ludwitt.hult/launcher");

    expect(parseServerEnv(VALID).ludwitt.launcherUrl).toBeUndefined();

    expect(() =>
      parseServerEnv(withEnv({ LUDWITT_LAUNCHER_URL: "http://ludwitt.hult" })),
    ).toThrow(EnvironmentError);
  });
});

describe("parseServerEnv — error messages must not leak secrets", () => {
  const SECRET = "super-secret-value-that-must-never-be-printed";

  it("does not echo a rejected API key", () => {
    // An empty key is rejected; make sure a *wrong* secret is never echoed either
    // by feeding a secret into a field that fails for a different reason.
    // Carry the secret in a field that is guaranteed to fail validation, so the
    // error path is exercised and can be checked for leakage.
    let message = "";
    try {
      parseServerEnv(
        withEnv({ DATABASE_URL: SECRET, LUDWITT_API_KEY: SECRET }),
      );
    } catch (error) {
      message = String(error instanceof Error ? error.message : error);
    }

    expect(message).not.toBe("");
    expect(message).not.toContain(SECRET);
    expect(message).toContain("DATABASE_URL");
  });

  it("does not echo a rejected JWT secret", () => {
    let message = "";
    try {
      parseServerEnv(withEnv({ LUDWITT_JWT_SECRET: "tiny" }));
    } catch (error) {
      message = String(error instanceof Error ? error.message : error);
    }

    expect(message).not.toContain("tiny");
    expect(message).toContain("LUDWITT_JWT_SECRET");
  });

  it("collects every issue rather than stopping at the first", () => {
    try {
      parseServerEnv({ NODE_ENV: "development" });
      expect.unreachable("expected EnvironmentError");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvironmentError);
      expect((error as EnvironmentError).issues.length).toBeGreaterThan(3);
    }
  });
});
