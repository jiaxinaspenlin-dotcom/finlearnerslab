# FinLearnersLab

**Financial experiments for real life.**

FinLearnersLab is an interactive financial-literacy application. Learners build understanding
by making decisions inside realistic simulations rather than by reading alone — they
allocate a month of pay, meet a repair they did not plan for, choose a payment against
a balance carrying interest, and watch what time does to money set aside.

It is built as a Ludwitt/Hult learning-platform app: learners arrive through a signed
launch from the platform, and their learning milestones are reported back as platform
learning events.

> **FinLearnersLab provides educational simulations and general financial-literacy
> information. It does not provide individualized financial, investment, tax, or
> legal advice.**

---

## Status

| Stage | Scope | State |
| --- | --- | --- |
| 1 | Inspection and architecture plan | Complete |
| 2A | Foundation: app, database, environment validation, tests, CI | Complete |
| 2B | Ludwitt integration: JWT launch, sessions, event client, metrics | Complete |
| 2C | Learning engine: labs, deterministic maths, attempts, progress | Complete |
| 3 | Public and learner UI, Finance Brain, heartbeat, accessibility | Complete |
| 4 | Launch readiness: icon, metadata, docs, reviews | Complete |
| 5 | Ludwitt OAuth sign-in, deployment | **Complete** |

**Registered and deployed.** Client id `le_341a97f778fba1030b0466`; learners sign
in with Ludwitt. See [docs/REGISTRATION.md](docs/REGISTRATION.md) and
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## What FinLearnersLab is

**Simulation-first.** Money problems are rarely about not knowing a term — they are
about a finite amount having to cover competing things. Every lab puts the learner in
that position and shows what each choice costs.

**Four structured labs**, each following one loop, plus **Finance Brain**, a concept
map of how the ideas connect. Progress is personal: FinLearnersLab has no leaderboard, no
ranking, and no score.

**Deterministic.** Every number a learner sees comes from a pure, tested function.
No language model is ever used to produce a figure — interest, balances, payoff
estimates, percentages, and compounding are all computed in code with unit tests.

### The learning loop

```
Concept → Scenario → Decision → Feedback → Explanation → Retry → Reflection → Completion
```

A learner cannot complete a lab without at least one meaningful submission. That rule
is enforced on the server, and it is also what guarantees a non-heartbeat learning
event per session.

## The four labs

**Lab 01 — Build a Budget.** Allocate a month of take-home pay across housing,
utilities, groceries, transport, insurance, entertainment, savings, debt repayment,
and discretionary spending. Feedback reports what the allocation does — fixed-cost
share, whether savings exist, whether debt is covered — and the tradeoffs it created.
It deliberately does **not** grade against a universal budgeting percentage.

**Lab 02 — Build Your Safety Net.** Two unexpected costs: a $900 car repair and a
two-month income gap. Choose where the money comes from, combining emergency savings,
checking, reduced spending, and credit. Feedback explains liquidity, the cost of
borrowing, and what buffer remains. Credit is never treated as a failure — it is
priced.

**Lab 03 — Understand the Cost of Debt.** Choose a monthly payment against a $4,200
balance at 21.9% APR. See the monthly interest, payoff time, total interest, and the
effect of paying more. When a payment does not exceed the interest, FinLearnersLab says the
balance never clears rather than showing a very large number that implies an ending.

**Lab 04 — Make Your Money Work.** Explore compounding, time horizon, risk, and
diversification under clearly labelled hypothetical assumptions. No security, fund, or
crypto asset is ever named, and no return is implied to be guaranteed. Risk is shown
as a range, because a single projected number hides what matters.

## Finance Brain

An interactive concept map of the 24 ideas the labs teach, joined by 31 labelled
relationships — *emergency fund reduces reliance on credit*, *monthly payment
determines payoff time*.

- **Graph view** shows the structure: four clusters, and which ideas bridge them.
- **List view** carries the same concepts and the same labelled relationships as
  semantic HTML. It is an equal view, not a fallback, and it is the default on narrow
  screens.

Each concept shows a definition, why it matters, an example, its connections, and a
link into the lab that practises it. State is derived from the learner's own progress
— **Not explored**, **Explored**, **Practised** — with no numeric mastery score and no
comparison between learners. Finance Brain supplements the labs; it never replaces
them.

---

## Technology

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19 |
| Language | TypeScript, `strict` plus `noUncheckedIndexedAccess` |
| Styling | Tailwind CSS v4, CSS-first tokens |
| Database | PostgreSQL 16+ via Prisma 7 (`@prisma/adapter-pg`) |
| Validation | Zod 4 at every input boundary |
| JWT | `jose`, HS256 with an explicit algorithm allowlist |
| Charts | Hand-written SVG — no charting dependency |
| Tests | Vitest, Playwright, `@axe-core/playwright` |
| CI | GitHub Actions with a Postgres service container |
| Hosting | Vercel + Neon Postgres |

_Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)._

---

## Local setup

**Requirements:** Node 22+, PostgreSQL 16+.

```bash
git clone https://github.com/jiaxinaspenlin-dotcom/finlearnerslab.git finlearnerslab
cd finlearnerslab
npm install
```

### 1. Databases

```bash
createdb finlearnerslab_dev
createdb finlearnerslab_test
```

### 2. Environment

```bash
cp .env.example .env
```

Then edit `.env`:

- `DATABASE_URL` — e.g. `postgresql://YOUR_USER@localhost:5432/finlearnerslab_dev?schema=public`
- `TEST_DATABASE_URL` — the same, but `finlearnerslab_test`. Kept separate so a test run can
  never truncate your development data.
- `DIRECT_DATABASE_URL` — leave empty locally.
- `LUDWITT_ENV` — keep `sandbox`.
- Until FinLearnersLab is registered, use synthetic development credentials:
  - `LUDWITT_APP_ID` — any valid UUID, e.g. `00000000-0000-4000-8000-000000000001`
  - `LUDWITT_API_KEY` — any non-empty string
  - `LUDWITT_JWT_SECRET` — 16+ characters:
    `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
- `ENABLE_DEV_LAUNCH="true"`

FinLearnersLab validates its whole environment at startup and **refuses to boot** on anything
missing, malformed, or contradictory. Error messages name variables only, never
values, so a misconfiguration cannot print a secret.

> **Postgres.app users (macOS).** Postgres.app gates connections behind a per-binary
> permission dialog that cannot run headlessly, so the dev server and Playwright are
> refused with `Postgres.app rejected "trust" authentication`. Give the role a password
> and require it for FinLearnersLab's databases only — every other local database keeps its
> existing `trust` rules:
>
> ```sql
> ALTER ROLE your_user WITH PASSWORD 'choose-one';
> ```
> ```conf
> # in pg_hba.conf, ABOVE the existing trust lines
> local   finlearnerslab_dev,finlearnerslab_test   your_user                  scram-sha-256
> host    finlearnerslab_dev,finlearnerslab_test   your_user   127.0.0.1/32   scram-sha-256
> host    finlearnerslab_dev,finlearnerslab_test   your_user   ::1/128        scram-sha-256
> ```
>
> Then `SELECT pg_reload_conf();` and put the password in your connection strings.

### 3. Schema and content

```bash
npm run db:generate    # Prisma client (also run automatically by `npm run build`)
npm run db:deploy      # apply migrations
npm run db:seed        # upsert the authored labs and scenarios (idempotent)
```

Prepare the test database too:

```bash
DIRECT_DATABASE_URL="postgresql://YOUR_USER@localhost:5432/finlearnerslab_test?schema=public" \
  npm run db:test:setup
```

### 4. Run it

```bash
npm run dev     # http://localhost:3000
```

Then open **`/api/dev/launch`** to enter as a synthetic learner. It mints a launch
token and redirects through the *real* `/launch` route, so development exercises the
same verification and session code a genuine Ludwitt launch does. Add `?learner=b` for
a second, independent learner.

> **A local production build** needs `ENABLE_DEV_LAUNCH=false`, because `next build`
> sets `NODE_ENV=production` and FinLearnersLab refuses to start with the dev launcher enabled
> there. That guard is intentional:
>
> ```bash
> ENABLE_DEV_LAUNCH=false npm run build
> ```

### Clearing accumulated development data

End-to-end runs create a synthetic learner per test, so `finlearnerslab_dev` fills up:

```bash
npm run db:reset-dev-data
```

It deletes learner data only and keeps the authored labs and scenarios. It refuses to
run unless `NODE_ENV` and `LUDWITT_ENV` are non-production, the database is named
`finlearnerslab_dev` or `finlearnerslab_test`, **and** the host is local. To clean up by hand instead,
truncate `users` with `CASCADE` — every learner table hangs off it.

---

## Environment variables

Full annotated reference: [`.env.example`](.env.example).

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Runtime Postgres connection. **Pooled** in production. |
| `DIRECT_DATABASE_URL` | production | Unpooled connection, used only by Prisma migrations. |
| `TEST_DATABASE_URL` | local tests | Test database, kept separate from `DATABASE_URL`. |
| `LUDWITT_ENV` | yes | Exactly `sandbox` or `production`. Fails closed on anything else. |
| `LUDWITT_CLIENT_ID` | yes | OAuth client id. Falls back to `LUDWITT_APP_ID`. |
| `LUDWITT_CLIENT_SECRET` | yes | OAuth client secret. **Server-only.** Falls back to `LUDWITT_JWT_SECRET`. |
| `LUDWITT_OAUTH_BASE` | no | Defaults to `https://pitchrise.ludwitt.com`. |
| `LUDWITT_APP_ID` | yes | Legacy name for the client id. |
| `LUDWITT_API_KEY` | yes | Legacy events key. **Server-only.** |
| `LUDWITT_JWT_SECRET` | yes | Legacy launch secret. **Server-only.** |
| `LUDWITT_SANDBOX_API_BASE` | no | Defaults to `https://sandbox.api.ludwitt.hult/v1`. |
| `LUDWITT_PRODUCTION_API_BASE` | no | Defaults to `https://api.ludwitt.hult/v1`. |
| `LUDWITT_LAUNCHER_URL` | no | Optional https link back to the platform. |
| `NEXT_PUBLIC_APP_URL` | yes | Public base URL. The only public-prefixed variable. |
| `ENABLE_DEV_LAUNCH` | no | Development launcher. Must be `false` in production. |

**No secret is ever prefixed `NEXT_PUBLIC_`.** `.env` is gitignored.

> The `.hult` hostnames in the legacy events configuration do not resolve; the
> real platform is `pitchrise.ludwitt.com`. Both base URLs stay
> environment-configurable.

---

## Ludwitt/Hult integration

_Full contract: [docs/LUDWITT-INTEGRATION.md](docs/LUDWITT-INTEGRATION.md)._

### Sign-in (OAuth 2.0 + PKCE)

```
Sign in with Ludwitt → /auth/signin → Ludwitt consent
  → /auth/callback?code&state → token exchange → userinfo → session → /labs
```

`/auth/signin` mints a CSRF `state` and a PKCE verifier, seals them into a signed,
httpOnly, ten-minute cookie, and redirects to Ludwitt. `/auth/callback` verifies
the state in constant time, exchanges the code **server-to-server** so
`client_secret` never reaches the browser, and reads identity from
`/api/oauth/userinfo`. The learner is keyed on the platform's `sub`.

Scopes requested: **`profile` only.** `credits:read` and `credits:spend` are
available, but FinLearnersLab computes every figure with pure tested functions and
makes no AI calls — asking a learner to grant spending permission the app cannot
use would be asking for power it has no use for.

### Legacy launch

```
GET /launch?token={JWT} → verify → session → /labs
```

The token is HS256 and must carry `sub`, `email`, `app_id`, `iat`, and `exp`.
Verification is entirely server-side: explicit algorithm allowlist, signature,
expiry, every required claim, UUID shape for `sub` and `app_id`, and an exact
`app_id` match against `LUDWITT_APP_ID`. A failure shows one message — *"Launch
FinLearnersLab from Ludwitt/Hult."* — and never says which check failed.

### Events — not supported by this platform

The published platform surface is OAuth, credits, and a hosted data API. **There
is no learning-events endpoint**, so the code below targets endpoints that do not
exist and always fails — harmlessly, since the domain write commits first and no
learner work depends on delivery. It is retained only until the Week 4
requirement is settled; see
[docs/LUDWITT-INTEGRATION.md](docs/LUDWITT-INTEGRATION.md) §7.

The four names it would send:

| When | Event | Metadata |
| --- | --- | --- |
| A learner opens a lab | `lesson_started` | `{ lab_id }` |
| A learner submits a decision | `quiz_submitted` | `{ lab_id, scenario_id, attempt }` |
| A learner completes a lab | `lesson_completed` | `{ lab_id }` |
| Every 60s while genuinely active | `session_heartbeat` | `{}` |

`lesson_started` is sent at most once per session per lab, and `lesson_completed`
exactly once. Every attempt is recorded in `LudwittEventRecord` with its outcome.

FinLearnersLab's richer internal analytics (`lab_opened`, `concept_opened`,
`relationship_viewed`, and six more) stay in `InternalActivity` and are **never** sent
to the platform.

### Metrics

A server-only client exists for `GET /apps/{app_id}/metrics`, on the same basis as
the events client: the platform publishes no such endpoint. FinLearnersLab has
never counted cohort metrics locally and does not start now.

### Routes

| Route | Purpose |
| --- | --- |
| `GET /` | Public homepage |
| `GET /auth/signin` | Starts Ludwitt sign-in: mints state + PKCE, redirects to consent |
| `GET /auth/callback` | Completes sign-in: verifies state, exchanges the code, creates a session |
| `POST /auth/signout` | Revokes upstream, forgets tokens, ends the session |
| `GET /launch?token={JWT}` | Legacy launch endpoint. This platform never calls it. |
| `GET /launch/error` | Sign-in prompt for anyone without a session. `noindex`. |
| `GET /labs` | Dashboard and personal progress |
| `GET /labs/[slug]` | A lab. Opening it sends `lesson_started`. |
| `GET /finance-brain` | The concept map |
| `GET /progress` | The learner's own record |
| `POST /api/labs/[slug]/open` · `…/scenarios/[scenarioSlug]/submit` · `…/reflection` · `…/complete` | Learning actions |
| `GET /api/progress` | Learner-scoped progress |
| `POST /api/session/heartbeat` | Heartbeat. Reads no request body. |
| `POST /api/finance-brain/activity` | Internal-only analytics |
| `GET /api/dev/launch` | Development launcher. **404 in production.** |

---

## Security

- **OAuth state is signed, not merely httpOnly.** `httpOnly` stops a script
  reading a cookie; it does not stop an attacker setting one, and a planted
  `state` is exactly the CSRF that `state` exists to prevent.
- **PKCE with S256.** The verifier never leaves the server.
- **The code exchange is server-to-server**, so `client_secret` never reaches a
  browser.
- **JWT verified server-side** with an explicit HS256 allowlist — `alg: none` and
  algorithm substitution are rejected structurally by `jose`, not by convention.
- **The API key is server-only.** `import "server-only"` makes a client-component
  import a build error; this is verified, not assumed.
- **Opaque session cookie.** 32 random bytes; only its **SHA-256 hash** is stored, so
  database read access cannot mint a session. `httpOnly`, `SameSite=Lax`, `Secure` in
  production.
- **The raw launch JWT is never persisted and never logged.** Failures record a reason
  code only.
- **No Ludwitt secret reaches the browser**, and the browser never calls Ludwitt.
- **Identity is never client-supplied.** User id, session id, app id, and event names
  are resolved from the cookie; forged fields are ignored or refused.
- **Origin-checked mutations**, on top of `SameSite=Lax`.
- **Sandbox and production are separated by `LUDWITT_ENV` alone** — never `NODE_ENV`.
- **The dev launcher cannot exist in production**: it 404s, and the app refuses to
  boot if it is enabled with `NODE_ENV=production`.

## Privacy

- The persistent external identity is the JWT `sub`, **not** email.
- Email is shown only to the learner themselves, never publicly, never for marketing,
  and never in page metadata.
- Reflections are private — never shared, never sent to Ludwitt, never logged.
- Attempts, progress, and Finance Brain state are scoped to one learner.
- **No leaderboard, no ranking, no percentile, no score, no streak.**
- Learning routes are `noindex` and disallowed in `robots.txt`.

## Financial limitations

> FinLearnersLab provides educational simulations and general financial-literacy information.
> It does not provide individualized financial, investment, tax, or legal advice.

- Simulations use **simplified assumptions**, shown to the learner beside every figure.
  Debt uses a nominal monthly rate of `APR ÷ 12`, interest accruing monthly, with no
  fees, penalty rates, or rate changes.
- **Growth examples are hypothetical.** Rates are assumptions chosen to illustrate
  arithmetic, not forecasts. Real returns vary, can be negative, and are not knowable
  in advance.
- Outputs are **educational**. They do not model tax, inflation, credit-score effects,
  or individual circumstances, and a simulated outcome does not predict a real one.

---

## Tests

```bash
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm test               # Vitest: unit + integration (needs finlearnerslab_test)
npm run test:e2e       # Playwright: end-to-end + axe, desktop and mobile
```

The Ludwitt platform is **always mocked**; global `fetch` is disabled in Vitest so a
missed mock fails loudly rather than opening a socket. CI never needs real credentials.

Coverage includes the full JWT verification matrix, session resume and revocation,
event payloads and retry policy, every financial function with its edge cases,
authored-content linting for advice language, the complete learner journey, heartbeat
lifecycle, and axe scans of every page and state on desktop and mobile.

## Deployment

Vercel + Neon, with a pooled runtime connection and a direct connection for
migrations. Step-by-step: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Registration

Prepared metadata: [docs/REGISTRATION.md](docs/REGISTRATION.md).
Evidence checklist: [docs/REVIEW-EVIDENCE.md](docs/REVIEW-EVIDENCE.md).

---

## Known limitations

- **One active cookie per learning session.** Only the token's hash is stored, so
  resuming issues a fresh cookie. Invisible within one browser; across independent
  devices inside the 30-minute window, the earlier device must relaunch.
- The launch token remains in the browser's history entry for `/launch?token=…`.
  Inherent to the platform's design; mitigated with `Referrer-Policy: no-referrer`,
  `Cache-Control: no-store`, never logging or storing it, and a short expiry.
- `lesson_started` uses a check-then-send, so two simultaneous opens could
  theoretically both send. The window is milliseconds and a duplicate is harmless.
- Lab 02 explains over-funding in feedback rather than blocking it — that is the
  intended teaching.
- Vitest runs test files serially, as they share one database.
