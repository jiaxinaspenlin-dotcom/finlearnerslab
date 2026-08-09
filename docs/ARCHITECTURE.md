# FinLearnersLab — Architecture

Status: **built, registered, and deployed.** Learners sign in with Ludwitt OAuth.

---

## 1. Shape of the system

```
Sign in with Ludwitt
   │  GET /auth/signin  → Ludwitt consent → GET /auth/callback?code&state
   ▼
FinLearnersLab server
   │  verify state (constant time) · exchange code server-to-server
   │  GET /api/oauth/userinfo · resolve User by `sub` · create or resume session
   │  Set-Cookie: finlearnerslab_session  (opaque, httpOnly, SameSite=Lax)
   ▼
Redirect into the application

Browser                                  ← never holds api_key, jwt_secret, or the raw JWT
   │  POST /api/…                        (Origin-checked, Zod-validated)
   ▼
Route handler
   │  resolve identity + session FROM THE COOKIE (never from the request body)
   │  persist the domain change (Attempt, LabProgress, Reflection)
   ▼
Ludwitt client (server-only)
   │  POST /apps/{app_id}/events  ·  Bearer api_key  ·  5s timeout
   ▼
LudwittEventRecord  (PENDING → DELIVERED | FAILED)
```

The single most important structural rule: **the browser is not a participant in the
Ludwitt integration.** It cannot name an event, supply a user ID, supply a session ID,
or reach the platform. Every one of those is resolved server-side from the session
cookie.

## 2. Directory layout

```
src/
  app/                 Routes. Marketing, /launch, /labs/[slug], /progress, /api/*
  lib/
    env-schema.ts      Pure, testable environment rules
    env.ts             server-only; validates the real process.env at load
    db.ts              server-only; Prisma client singleton
    disclaimer.ts      Required product copy, single source of truth
    http/origin.ts     Origin check for state-changing requests
    ludwitt/           oauth · identifiers · jwt · client · metrics  (server-only)
    session/           token hashing, session lifecycle, OAuth sign-in bridge
    dev/               server-only synthetic launcher (dev-only, fails closed)
    finance/           pure deterministic calculators (money · budget · debt · growth)
    learning/          service (open/submit/reflect/complete) · progress · activity
    finance-brain/     deterministic, precomputed concept-graph layout
  content/             types · schema · labs/ · finance-brain (authored content)
  components/          UI · charts/ · ui/ primitives · heartbeat · concept map
  generated/prisma/    Prisma client output. Generated, gitignored, never edited.
prisma/                schema · migrations · idempotent seed
tests/                 Vitest unit and integration suites
e2e/                   Playwright end-to-end and accessibility specs
docs/                  This directory
```

## 3. Data model

Ten tables, grouped by concern. Full definitions and inline rationale live in
[`prisma/schema.prisma`](../prisma/schema.prisma).

**Identity**
- `User` — internal learner. Deliberately holds no personal data.
- `LudwittIdentity` — external identity, keyed on `ludwittUserId` (the JWT `sub`).
  Personal data is isolated here so it can be minimised or purged independently.

**Session**
- `LearningSession` — one learning sitting. Also serves as the FinLearnersLab application
  session.

**Content**
- `Lab`, `Scenario` — seeded from typed TypeScript modules.

**Learner activity**
- `Attempt`, `Reflection`, `LabProgress`.

**Integration evidence**
- `LudwittEventRecord` — every delivery attempt and its outcome.
- `InternalActivity` — FinLearnersLab's richer internal analytics, never sent to Ludwitt.

### Three decisions worth stating

**Money is stored as integer cents.** Never floats, never a Decimal type used loosely.
Rounding happens once, at a boundary, in a tested function.

**Content is authored in TypeScript and seeded into Postgres.** The TypeScript modules
are the source of truth: type-safe scenario data, reviewable in a pull request, no
drift between environments. The tables exist so `Attempt` and `LabProgress` get real
foreign keys. The seed is idempotent and upserts by slug.

**The application session and the learning session are one row.** A separate session
table would duplicate the same lifecycle for no benefit — `LearningSession` already
carries the identity and timestamps a session needs.

## 4. Session architecture

The cookie holds 32 random bytes, base64url-encoded. **Only the SHA-256 hash is stored**
in `LearningSession.sessionTokenHash`, so read access to the database cannot mint a
usable session.

| Attribute | Value | Reason |
| --- | --- | --- |
| `httpOnly` | always | JavaScript must never read the session token |
| `secure` | production | Plaintext transport would expose the token |
| `sameSite` | `Lax` | The launch is a cross-site top-level navigation. `Strict` risks the cookie being withheld on that redirect chain; `Lax` still blocks cross-site POSTs |
| `path` | `/` | — |
| Lifetime | ~8 hours, plus `expiresAt` enforced server-side | The cookie is a hint; the database row is the authority |

**Create or resume.** On a valid launch, FinLearnersLab resumes an existing session for the
same `(user, app_id)` when it is not expired, not revoked, and `lastActiveAt` is within
**30 minutes**. Otherwise it creates a new session UUID. This stops a page refresh from
fragmenting one learning sitting across many sessions, while still starting a genuinely
new session for a genuinely new sitting.

## 5. Environment and fail-closed configuration

`src/lib/env-schema.ts` holds the rules as a pure function; `src/lib/env.ts` applies
them to the real `process.env` at module load and is marked `server-only`.

Non-negotiables encoded there:

1. **`LUDWITT_ENV` alone selects the platform.** `NODE_ENV` is never consulted for that
   decision. A sandbox configuration cannot resolve to the production API — there is a
   test asserting exactly that.
2. **Any unrecognised value throws.** No defaults for environment selection, no
   "helpful" coercion of `"1"` or `"yes"` into a boolean.
3. **`ENABLE_DEV_LAUNCH=true` with `NODE_ENV=production` refuses to start.** The
   synthetic launcher cannot exist in production.
4. **Error messages name variables, never values.** Several of these variables are
   secrets, and a startup failure must not print one into a build log.

Surrounding whitespace is trimmed — that is an editing artefact of `.env` files. Casing
and spelling are not forgiven.

## 6. Ludwitt integration

**The platform is OAuth, not a JWT launcher.** It publishes no learning-events
API — see [LUDWITT-INTEGRATION.md](LUDWITT-INTEGRATION.md) §1. Sign-in is an
ordinary authorization-code flow with PKCE; the event client and the JWT launch
route remain in the tree but target endpoints that do not exist, and are retained
only until the Week 4 requirement is settled (§7 of that document).

The OAuth flow reuses `startLearningSession` wholesale, so it inherits everything
already built and tested: the learner keyed on the platform's `sub` rather than
email, the 30-minute resume window, the opaque cookie whose SHA-256 hash alone is
stored, and identity resolved from that cookie on every request.

See [LUDWITT-INTEGRATION.md](LUDWITT-INTEGRATION.md) for the full contract. Structural
points that belong here:

- One server-only module owns all platform traffic. `import "server-only"` makes a
  client-component import a **build error** rather than a runtime hope.
- The domain write commits **before** delivery is attempted, so a platform outage can
  never lose a learner's work or block their progress.
- Delivery is attempted within the request so a real HTTP status is captured, with a
  5-second timeout and at most 2 retries on network errors and 5xx only. A 4xx is a
  contract error and is never retried.
- Every attempt writes a `LudwittEventRecord`. That table is the integration evidence.
- Transport (HTTP, retries, timeouts) is separated from persistence (records), so the
  status and retry rules are testable without a database.
- Route handlers read the session cookie from the `NextRequest` rather than via
  `next/headers`. That keeps each handler a plain function of its request — testable
  directly, with no request-scope shim.

## 7. Financial calculation strategy

Pure functions in `src/lib/finance/`, with no I/O and no dependency on the request:
`money` (integer cents, rounding, parsing), `budget` (totals, remainder, shares),
`debt` (APR conversion, monthly interest, payoff simulation, payment comparison), and
`growth` (compounding, ranges).

**No language model is ever used for a number.** Interest, balances, payoff estimates,
percentages, compounding, and totals are computed in tested code. A model that is
plausibly wrong about money is worse than useless in a financial-literacy product.

Assumptions are documented in code and rendered to the learner beside every result —
for example, that the monthly rate is the nominal `APR ÷ 12` rather than an effective
annual rate. The payoff simulator detects the case where the payment never exceeds
accruing interest and says so, rather than looping.

## 8. Testing strategy

| Layer | Tool | Covers |
| --- | --- | --- |
| Unit | Vitest | Environment rules, JWT verification matrix, event payload and URL construction, metrics parsing, all financial maths |
| Integration | Vitest + Postgres + mocked `fetch` | Launch → session creation, identity resolved by `sub`, event field correctness, cross-session submission refused, 202 → `DELIVERED` / non-202 → `FAILED`, network failure does not break the learner flow |
| End-to-end | Playwright | The full synthetic-launch journey, with the platform intercepted |
| Accessibility | `@axe-core/playwright` | Every page, plus keyboard navigation, focus visibility, mobile viewport, reduced motion, form labelling |

`server-only` throws under Vitest's Node resolution, so the Vitest config aliases it to
a stub (`tests/stubs/server-only.ts`). The real package still guards the actual Next.js
client bundle at build time — the alias affects tests only.

## 9. CI

`.github/workflows/ci.yml` — a `verify` job (typecheck, lint, unit and integration
tests, production build) against a `postgres:16` service container, then an `e2e` job
(Playwright plus axe). Node 22.

All credentials in CI are synthetic and visibly so. Pull-request CI never requires real
Ludwitt credentials and never contacts the platform.

## 9a. The learning engine

`src/lib/learning/service.ts` owns the four transitions. Every function takes a
`ResolvedSession` produced from the cookie — nothing accepts an identity from a
caller. Three rules matter most:

**The domain write commits before delivery is attempted.** A platform outage can
never lose an attempt, roll back progress, or fail a learner's request.

**`lesson_started` is sent at most once per (learning session, lab).** The check is
the `LudwittEventRecord` table itself. Session-scoped rather than lifetime-scoped: a
learner returning in a genuinely new sitting has started a new lesson; a refresh or a
second tab within one sitting has not.

**Completion is derived, not asserted.** `completeLab` requires an attempt on every
required scenario plus a reflection where the lab demands one, then claims completion
with a conditional `updateMany` guarded on `completedAt: null`. Only the request that
actually sets the timestamp sends `lesson_completed`, so completion is idempotent
under refresh and under concurrency.

## 9b. The user interface

Server Components by default. Four components are interactive and therefore
client-side: the scenario workbench, the lab closeout, the concept map, and the
heartbeat. Everything else — pages, cards, charts, primitives — ships no JavaScript.

**Charts are hand-written SVG**, built from a `visuals` payload the evaluator
computes alongside the figures. No charting dependency, and nothing recalculates a
number in the browser: the running total in the workbench is a live preview built
from the same shared `dollarsToCents`, but the server stays authoritative at
submission. Every chart carries a mandatory `altText` rendered as a visible caption,
so the information survives without the picture.

**Nothing animates.** There are no transitions on data, no counters, and no physics
in the concept graph — its layout is precomputed once with a seeded generator. The
global `prefers-reduced-motion` rule is therefore a backstop rather than the
mechanism, which is why the product is identical with motion disabled.

**The heartbeat lives in the learning chrome only**, so an open marketing tab never
reports activity. It stops on a hidden tab, on a 401/403, on unmount, and after an
absolute cap; a module-level guard prevents duplicate timers across remounts.

## 10. Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). Vercel plus Neon Postgres, with a pooled runtime
connection (`DATABASE_URL`) and a direct connection for migrations
(`DIRECT_DATABASE_URL`) so that serverless invocations cannot exhaust Postgres
connections.
