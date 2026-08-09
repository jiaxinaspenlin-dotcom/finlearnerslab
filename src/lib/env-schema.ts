import { z } from "zod";

import { platformIdentifierSchema } from "./ludwitt/identifiers";

/**
 * Pure environment parsing and validation.
 *
 * Kept separate from `./env` (which is `server-only` and reads the real
 * `process.env`) so that the rules below can be unit-tested against arbitrary
 * inputs without mutating global state.
 *
 * Design rules, all of them deliberate:
 *
 *  1. FAIL CLOSED. Any unrecognised value throws. There is no "fall back to a
 *     sensible default" path for anything that selects an environment or enables
 *     a privileged route.
 *  2. `LUDWITT_ENV` — and nothing else — decides which Ludwitt API is contacted.
 *     `NODE_ENV` is never consulted for that decision.
 *  3. Error messages name VARIABLES, never VALUES, so a misconfiguration can
 *     never print a secret into a log or a build output.
 */

/** FinLearnersLab's own floor for the HS256 signing secret. Not a platform requirement. */
const MIN_JWT_SECRET_LENGTH = 16;

export type LudwittEnvironment = "sandbox" | "production";

export interface ServerEnv {
  readonly nodeEnv: "development" | "test" | "production";
  readonly isProduction: boolean;

  readonly databaseUrl: string;

  readonly ludwitt: {
    /** Which platform environment we talk to. Derived ONLY from LUDWITT_ENV. */
    readonly environment: LudwittEnvironment;
    readonly appId: string;
    readonly apiKey: string;
    readonly jwtSecret: string;
    /** Resolved API base for `environment`, without a trailing slash. */
    readonly apiBase: string;
    /** Optional https link back to the platform launcher. */
    readonly launcherUrl: string | undefined;

    /** OAuth client credentials. Server-only, never sent to the browser. */
    readonly clientId: string;
    readonly clientSecret: string;
    readonly oauthBase: string;
    readonly redirectUri: string;
  };

  readonly appUrl: string;
  readonly enableDevLaunch: boolean;
}

/**
 * Thrown when the environment is unusable. Carries only variable names and
 * reasons — never the offending values.
 */
export class EnvironmentError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(
      `Invalid FinLearnersLab environment configuration:\n` +
        issues.map((issue) => `  - ${issue}`).join("\n"),
    );
    this.name = "EnvironmentError";
    this.issues = issues;
  }
}

/** Treats empty / whitespace-only strings as absent. */
function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

/** A URL string restricted to an explicit protocol allowlist. */
function urlWithProtocol(protocols: readonly string[]) {
  return z.string().superRefine((value, ctx) => {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      ctx.addIssue({ code: "custom", message: "must be an absolute URL" });
      return;
    }
    if (!protocols.includes(parsed.protocol)) {
      ctx.addIssue({
        code: "custom",
        message: `must use ${protocols.join(" or ")} (got a different protocol)`,
      });
    }
  });
}

/**
 * Strips one matching pair of surrounding quotes.
 *
 * Applied ONLY to the closed-enum settings below. Pasting `.env` syntax into a
 * hosting dashboard is a common slip — the field wants a raw value, so `"false"`
 * arrives as seven characters — and for a field whose entire valid set is known,
 * stripping quotes cannot destroy meaning. It is the same class of forgiveness as
 * trimming whitespace.
 *
 * Deliberately NOT applied to secrets or URLs: a credential could legitimately
 * begin and end with a quote, and silently corrupting one produces a confusing
 * 401 later instead of a clear error now.
 */
function unquote(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const match = /^(["'])(.*)\1$/s.exec(value);
  return match ? match[2] : value;
}

/** Strict boolean: exactly "true" or "false". Absent means false. */
const strictBoolean = z
  .enum(["true", "false"], {
    error: 'must be exactly "true" or "false"',
  })
  .transform((value) => value === "true");

const rawSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"], {
      error: 'must be "development", "test", or "production"',
    })
    .default("development"),

  DATABASE_URL: urlWithProtocol(["postgres:", "postgresql:"]),

  // Fail-closed environment selector. No default: omitting it is an error, so a
  // deployment can never *accidentally* inherit an environment.
  LUDWITT_ENV: z.enum(["sandbox", "production"], {
    error: 'must be exactly "sandbox" or "production"',
  }),

  LUDWITT_APP_ID: platformIdentifierSchema,
  LUDWITT_API_KEY: z.string().min(1, { error: "must not be empty" }),
  LUDWITT_JWT_SECRET: z.string().min(MIN_JWT_SECRET_LENGTH, {
    error: `must be at least ${MIN_JWT_SECRET_LENGTH} characters`,
  }),

  LUDWITT_SANDBOX_API_BASE: urlWithProtocol(["https:"]).default(
    "https://sandbox.api.ludwitt.hult/v1",
  ),
  LUDWITT_PRODUCTION_API_BASE: urlWithProtocol(["https:"]).default(
    "https://api.ludwitt.hult/v1",
  ),

  LUDWITT_LAUNCHER_URL: urlWithProtocol(["https:"]).optional(),

  // --- OAuth -----------------------------------------------------------
  // The platform calls these client_id / client_secret. Both fall back to the
  // older names so an already-configured deployment keeps working without a
  // second round of environment edits; see `parseServerEnv` below.
  LUDWITT_CLIENT_ID: platformIdentifierSchema,
  LUDWITT_CLIENT_SECRET: z.string().min(MIN_JWT_SECRET_LENGTH, {
    error: `must be at least ${MIN_JWT_SECRET_LENGTH} characters`,
  }),
  LUDWITT_OAUTH_BASE: urlWithProtocol(["https:", "http:"]).default(
    "https://pitchrise.ludwitt.com",
  ),

  NEXT_PUBLIC_APP_URL: urlWithProtocol(["http:", "https:"]),

  ENABLE_DEV_LAUNCH: strictBoolean.default(false),
});

export type EnvSource = Record<string, string | undefined>;

/**
 * Validates a raw environment source and returns the resolved configuration.
 *
 * @throws {EnvironmentError} if anything is missing, malformed, or contradictory.
 */
export function parseServerEnv(source: EnvSource): ServerEnv {
  const candidate = {
    NODE_ENV: optional(source["NODE_ENV"]),
    DATABASE_URL: optional(source["DATABASE_URL"]),
    LUDWITT_ENV: unquote(optional(source["LUDWITT_ENV"])),
    LUDWITT_APP_ID: optional(source["LUDWITT_APP_ID"]),
    LUDWITT_API_KEY: optional(source["LUDWITT_API_KEY"]),
    LUDWITT_JWT_SECRET: optional(source["LUDWITT_JWT_SECRET"]),
    LUDWITT_SANDBOX_API_BASE: optional(source["LUDWITT_SANDBOX_API_BASE"]),
    LUDWITT_PRODUCTION_API_BASE: optional(source["LUDWITT_PRODUCTION_API_BASE"]),
    LUDWITT_LAUNCHER_URL: optional(source["LUDWITT_LAUNCHER_URL"]),
    // `client_id` is the same value the events contract called `app_id`, and the
    // client secret is what a deployment configured earlier put in
    // LUDWITT_JWT_SECRET. Falling back means an existing deployment does not
    // need re-configuring to gain OAuth.
    LUDWITT_CLIENT_ID:
      optional(source["LUDWITT_CLIENT_ID"]) ?? optional(source["LUDWITT_APP_ID"]),
    LUDWITT_CLIENT_SECRET:
      optional(source["LUDWITT_CLIENT_SECRET"]) ??
      optional(source["LUDWITT_JWT_SECRET"]),
    LUDWITT_OAUTH_BASE: optional(source["LUDWITT_OAUTH_BASE"]),
    NEXT_PUBLIC_APP_URL: optional(source["NEXT_PUBLIC_APP_URL"]),
    ENABLE_DEV_LAUNCH: unquote(optional(source["ENABLE_DEV_LAUNCH"])),
  };

  const parsed = rawSchema.safeParse(candidate);

  if (!parsed.success) {
    // Report variable names and reasons only. Never echo the received value —
    // several of these variables are secrets.
    const issues = parsed.error.issues.map((issue) => {
      const name = issue.path.join(".") || "(root)";
      const reason =
        issue.code === "invalid_type" && issue.input === undefined
          ? "is required but was not set"
          : issue.message;
      return `${name} ${reason}`;
    });
    throw new EnvironmentError(issues);
  }

  const value = parsed.data;
  const crossFieldIssues: string[] = [];

  // A production build must never ship the synthetic launcher. This is the
  // single most important cross-field rule in the application.
  if (value.ENABLE_DEV_LAUNCH && value.NODE_ENV === "production") {
    crossFieldIssues.push(
      'ENABLE_DEV_LAUNCH must be "false" when NODE_ENV is "production" ' +
        "(the development launcher is not permitted in production)",
    );
  }

  if (crossFieldIssues.length > 0) {
    throw new EnvironmentError(crossFieldIssues);
  }

  const apiBase =
    value.LUDWITT_ENV === "production"
      ? value.LUDWITT_PRODUCTION_API_BASE
      : value.LUDWITT_SANDBOX_API_BASE;

  return Object.freeze({
    nodeEnv: value.NODE_ENV,
    isProduction: value.NODE_ENV === "production",
    databaseUrl: value.DATABASE_URL,
    ludwitt: Object.freeze({
      environment: value.LUDWITT_ENV,
      appId: value.LUDWITT_APP_ID,
      apiKey: value.LUDWITT_API_KEY,
      jwtSecret: value.LUDWITT_JWT_SECRET,
      apiBase: stripTrailingSlash(apiBase),
      launcherUrl: value.LUDWITT_LAUNCHER_URL,
      clientId: value.LUDWITT_CLIENT_ID,
      clientSecret: value.LUDWITT_CLIENT_SECRET,
      oauthBase: stripTrailingSlash(value.LUDWITT_OAUTH_BASE),
      /**
       * Must EXACTLY match a redirect URI registered with Ludwitt, so it is built
       * from the configured public URL rather than from the incoming request —
       * a request-derived host would silently differ on a preview deployment and
       * the platform hard-fails a mismatch rather than redirecting.
       */
      redirectUri: `${stripTrailingSlash(value.NEXT_PUBLIC_APP_URL)}/auth/callback`,
    }),
    appUrl: stripTrailingSlash(value.NEXT_PUBLIC_APP_URL),
    enableDevLaunch: value.ENABLE_DEV_LAUNCH,
  });
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}
