import "server-only";

import { parseServerEnv, type ServerEnv } from "./env-schema";

/**
 * Validated server-side environment.
 *
 * Importing this module from a Client Component is a BUILD ERROR (`server-only`),
 * which is what keeps `LUDWITT_API_KEY` and `LUDWITT_JWT_SECRET` out of the browser
 * bundle structurally rather than by convention.
 *
 * Validation runs once, at module load — so a misconfigured deployment fails at
 * startup rather than silently misbehaving at runtime.
 *
 * The pure parsing logic lives in `./env-schema` so it can be unit-tested against
 * arbitrary inputs without mutating the real `process.env`.
 */
export const env: ServerEnv = parseServerEnv(process.env);

export type { ServerEnv };
