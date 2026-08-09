# FinLab

**Financial experiments for real life.**

FinLab is an interactive personal-finance learning application. Learners understand
practical financial concepts by making decisions inside realistic simulations rather
than only reading static lessons. It is built as a Ludwitt/Hult learning-platform app:
learners arrive through a signed launch from the platform, and their learning
milestones are reported back as platform learning events.

> **FinLab provides educational simulations and general financial-literacy
> information. It does not provide individualized financial, investment, tax, or
> legal advice.**

---

## Status

Built in stages. **Stages 1 through 3 are complete.**

| Stage | Scope | State |
| --- | --- | --- |
| 1 | Inspection and architecture plan | Complete |
| 2A | Foundation: app, database, environment validation, tests, CI, docs | Complete |
| 2B | Ludwitt integration: JWT launch, sessions, event client, metrics client | Complete |
| 2C | Learning engine: labs, scenarios, attempts, reflections, financial maths | **Complete** |
| 3 | Public and learner UI, Finance Brain, heartbeat, accessibility | **Complete** |
| 4 | Launch readiness: icon, registration content, security review | Not started |

The application is **not registered** with Ludwitt/Hult and **not deployed**.

---

## The learning loop

Every lab follows the same shape:

```
Concept → Scenario → Decision → Submit → Immediate feedback
   → Explanation → Retry or continue → Reflection → Completion
```

A learner cannot complete a lab without making at least one meaningful interactive
submission. That rule is enforced on the server, and it is also what guarantees at
least one non-heartbeat learning event per session.

## The four labs

| Lab | Title | Learners come away understanding |
| --- | --- | --- |
| 01 | Build a Budget | Fixed vs. variable expenses, needs vs. wants, intentional allocation, savings tradeoffs |
| 02 | Build Your Safety Net | What emergency funds are for, liquidity, planned costs vs. emergencies, savings vs. borrowing |
| 03 | Understand the Cost of Debt | APR, interest accumulation, minimum payments, repayment strategies, total borrowing cost |
| 04 | Make Your Money Work | Compound growth, time horizon, diversification, risk and return, saving vs. investing |

Lab 01 deliberately does **not** teach a single universal budgeting percentage as
"the correct answer" — feedback is scenario-specific reasoning. Lab 02 explains the
tradeoffs of using credit rather than discouraging it. Lab 04 names no securities and
labels every assumed rate as a hypothetical assumption.

_Full learning design: [docs/LEARNING-DESIGN.md](docs/LEARNING-DESIGN.md)._

---

## Technology

| Concern | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19 |
| Language | TypeScript, `strict` plus `noUncheckedIndexedAccess` |
| Styling | Tailwind CSS v4 (CSS-first tokens) |
| Database | PostgreSQL 16+ via Prisma 7 |
| Validation | Zod 4 at every input boundary |
| JWT | `jose`, HS256 with an explicit algorithm allowlist |
| Unit / integration tests | Vitest |
| Browser / accessibility tests | Playwright + `@axe-core/playwright` |
| CI | GitHub Actions with a Postgres service container |
| Hosting | Vercel + Neon Postgres |

_Architecture detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)._

---

## Local setup

**Requirements:** Node 22+, PostgreSQL 16+.

```bash
git clone <repository-url> finlab
cd finlab
npm install
```

### PostgreSQL

Create the development and test databases:

```bash
createdb finlab_dev
createdb finlab_test
```

### Environment

```bash
cp .env.example .env
```

Then edit `.env`:

- Set `DATABASE_URL` to your local database, e.g.
  `postgresql://YOUR_USER@localhost:5432/finlab_dev?schema=public`
- Leave `DIRECT_DATABASE_URL` empty locally.
- Keep `LUDWITT_ENV="sandbox"`.
- Until FinLab is registered with Ludwitt, use synthetic development credentials:
  - `LUDWITT_APP_ID` — any valid UUID, e.g. `00000000-0000-4000-8000-000000000001`
  - `LUDWITT_API_KEY` — any non-empty string
  - `LUDWITT_JWT_SECRET` — at least 16 characters; generate one with
    `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
- Set `ENABLE_DEV_LAUNCH="true"` for local development.

The application validates its entire environment at startup and **fails to boot** on
anything missing, malformed, or contradictory. Error messages name variables only,
never values, so a misconfiguration cannot print a secret.

### Database schema

```bash
npm run db:migrate    # apply migrations (development)
npm run db:seed       # upsert lab content
```

### Test database

Integration tests run against a **real** PostgreSQL database, because the behaviour
they cover — session resume windows, revoked sessions, foreign keys, cascades — is
database behaviour. Prepare it once:

```bash
createdb finlab_test
DIRECT_DATABASE_URL="postgresql://YOUR_USER@localhost:5432/finlab_test?schema=public" \
  npm run db:test:setup
```

Set `TEST_DATABASE_URL` in `.env` to that same connection string. The suite resolves
its database from `TEST_DATABASE_URL`, then `DATABASE_URL`, then a local default
naming your OS user — `TEST_DATABASE_URL` is separate so a local test run can never
truncate your development database. (Prisma, unlike `libpq`, will not infer a user
from a connection string that omits one.)

The Ludwitt platform is still never contacted — global `fetch` is disabled in tests.

> **Postgres.app users (macOS).** Postgres.app gates connections behind a per-binary
> permission dialog that cannot run headlessly, so the dev server and Playwright are
> refused with `Postgres.app rejected "trust" authentication`. Give the role a password
> and require it for FinLab's databases only — every other local database keeps its
> existing `trust` rules:
>
> ```sql
> ALTER ROLE your_user WITH PASSWORD 'choose-one';
> ```
> ```conf
> # in pg_hba.conf, ABOVE the existing trust lines
> local   finlab_dev,finlab_test   your_user                  scram-sha-256
> host    finlab_dev,finlab_test   your_user   127.0.0.1/32   scram-sha-256
> host    finlab_dev,finlab_test   your_user   ::1/128        scram-sha-256
> ```
>
> Then `SELECT pg_reload_conf();` and put the password in your connection strings.

### Run it

```bash
npm run dev           # http://localhost:3000
```

> **Running a production build locally.** `next build` sets `NODE_ENV=production`,
> and FinLab refuses to start when `ENABLE_DEV_LAUNCH=true` in production. That guard
> is intentional. To build locally, override the flag for that command:
>
> ```bash
> ENABLE_DEV_LAUNCH=false npm run build
> ```

---

## Environment variables

Full annotated reference: [`.env.example`](.env.example).

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Runtime Postgres connection. Pooled in production. |
| `DIRECT_DATABASE_URL` | production | Unpooled connection used only by Prisma migrations. |
| `LUDWITT_ENV` | yes | Exactly `sandbox` or `production`. Fails closed on anything else. |
| `LUDWITT_APP_ID` | yes | App UUID issued at registration. |
| `LUDWITT_API_KEY` | yes | Developer API key. Server-only. Never sent to the browser. |
| `LUDWITT_JWT_SECRET` | yes | HS256 secret used to verify launch tokens. Server-only. |
| `LUDWITT_SANDBOX_API_BASE` | no | Defaults to `https://sandbox.api.ludwitt.hult/v1`. |
| `LUDWITT_PRODUCTION_API_BASE` | no | Defaults to `https://api.ludwitt.hult/v1`. |
| `LUDWITT_LAUNCHER_URL` | no | Optional https link back to the platform launcher. |
| `TEST_DATABASE_URL` | local tests | Test-database connection, kept separate from `DATABASE_URL`. |
| `NEXT_PUBLIC_APP_URL` | yes | Public base URL. The only public-prefixed variable. |
| `ENABLE_DEV_LAUNCH` | no | Development-only synthetic launcher. Must be `false` in production. |

**No secret is ever prefixed with `NEXT_PUBLIC_`.** `.env` is gitignored;
`.env.example` contains no real values.

> The documented `.hult` API hostnames do not currently resolve in public DNS, so both
> base URLs are environment-configurable. No code change is needed if the programme
> supplies different hosts.

---

## Ludwitt/Hult integration

_Full contract: [docs/LUDWITT-INTEGRATION.md](docs/LUDWITT-INTEGRATION.md)._

### Routes

| Route | Purpose |
| --- | --- |
| `GET /launch?token={JWT}` | The platform launch endpoint. Verifies, creates or resumes a session, sets the cookie, redirects. |
| `GET /launch/error` | The learner-safe "Launch FinLab from Ludwitt/Hult." message. No diagnostic detail. |
| `GET /labs` | Lab index and this learner's own progress. |
| `GET /labs/[slug]` | A lab. Opening it sends `lesson_started`, at most once per session. |
| `POST /api/labs/[slug]/open` | Marks a genuine lab start. |
| `POST /api/labs/[slug]/scenarios/[scenarioSlug]/submit` | Submits one decision. Body carries **only** the answer. |
| `POST /api/labs/[slug]/reflection` | Saves a private reflection. |
| `POST /api/labs/[slug]/complete` | Completes a lab. Takes **no body** — the server decides. |
| `GET /api/progress` | This learner's own progress. |
| `POST /api/session/heartbeat` | Session heartbeat. Reads **no request body**. |
| `GET /finance-brain` | The concept map. Graph and list views. |
| `GET /progress` | The learner's own progress. |
| `POST /api/finance-brain/activity` | Internal-only exploration analytics. Never reaches Ludwitt. |
| `GET /api/dev/launch` | Development-only synthetic launcher. **404 in production.** |

### Trying it locally

With `ENABLE_DEV_LAUNCH="true"` in `.env`, visit
[http://localhost:3000/api/dev/launch](http://localhost:3000/api/dev/launch). It mints a
synthetic token and redirects through the *real* `/launch` route, so the development
path exercises exactly the same verification and session code a genuine launch does.
Add `?learner=b` for a second synthetic learner.

Summary of the behaviour:

- **Launch** — the platform redirects to `/launch?token={JWT}`. FinLab verifies the
  token server-side (HS256 only, expiry, required claims, UUID shape, and an exact
  `app_id` match), then creates or resumes a learning session and sets a secure
  httpOnly cookie. The raw token is never logged, never stored, and never exposed to
  client-side code.
- **Events** — FinLab sends only the four supported event names
  (`lesson_started`, `quiz_submitted`, `lesson_completed`, `session_heartbeat`) from a
  single server-only client. The browser never receives the API key and never calls
  Ludwitt directly.
- **Evidence** — every delivery attempt is recorded with its status and HTTP code.
- **Sandbox vs. production** — decided solely by `LUDWITT_ENV`, never by `NODE_ENV`.
  A visible "Ludwitt Sandbox" label appears whenever the sandbox is targeted.

---

## Testing

```bash
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
npm test              # Vitest unit + integration
npm run test:e2e      # Playwright end-to-end and accessibility
```

The Ludwitt platform API is **always mocked** in automated tests. CI does not depend
on external Ludwitt uptime and never requires real credentials — it uses synthetic
values that grant access to nothing.

Financial calculations are pure, deterministic functions with dedicated unit tests.
**No language model is ever used for a number** — interest, balances, payoff
estimates, percentages, compounding, and totals are all computed in tested code.

---

## Deployment

_Detail: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)._ Target is Vercel plus Neon Postgres,
with a pooled runtime connection and a direct connection for migrations. Nothing is
deployed yet.

## App registration

_Detail: [docs/LUDWITT-INTEGRATION.md](docs/LUDWITT-INTEGRATION.md)._ FinLab is not yet
registered. The exact values to enter are prepared in Stage 4.

---

## Finance Brain

A supplemental concept map of the ideas the four labs teach — 24 concepts, 31
labelled relationships. Every concept routes back into the lab that practises it;
it never becomes a competing curriculum.

Two equal views, not a graph with a fallback: **Graph** shows spatial structure,
**List** carries the same concepts and the same labelled relationships as semantic
HTML. Narrow viewports default to the list. The layout is precomputed with a seeded
simulation, so positions are identical on every visit and nothing animates.

Concept state (`Not explored` / `Explored` / `Practised`) is derived from progress
the learner already has. There is no mastery score and no ranking.

Browsing is recorded as FinLab-internal analytics only — `finance_brain_opened`,
`concept_opened`, `relationship_viewed`. Ludwitt still receives exactly four event
names, and none of these is one of them.

## Privacy

FinLab minimises what it stores.

- The persistent external identity is the JWT `sub`, **not** email.
- Email is stored only to show learners their own signed-in identity. It is never
  displayed publicly, never used for marketing, and no marketing opt-in is created.
- The raw launch JWT is never persisted.
- No credentials, headers, or tokens are written to any database column or log line.
- Progress, attempts, reflections, and event delivery logs are private to the learner.
- There is no leaderboard, no ranking, and no cross-learner comparison anywhere.

## Known limitations

- **One active cookie per learning session.** Because only the SHA-256 hash of the
  session token is stored, the previous token is unrecoverable, so resuming a session
  necessarily issues a fresh cookie. Within one browser this is invisible — the new
  cookie replaces the old one in the jar both tabs share. Across *independent* contexts
  (a phone and a laptop launching the same lab within the 30-minute window) the earlier
  device's cookie stops working and that learner must relaunch from Ludwitt. Supporting
  concurrent devices on one session would need a separate `SessionToken` table; it is
  not required for the Week 4 merge bar and has not been built.
- The launch token remains in the browser's history entry for `/launch?token=…`. That
  is inherent to the platform's launch design. FinLab limits the blast radius by sending
  `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, never logging or storing
  the token, and relying on its short expiry.
- FinLab's simulations are simplified teaching models. They do not account for tax,
  inflation, fees, credit-score effects, variable rates, or individual circumstances.
- Debt payoff and compound-growth projections use stated, clearly labelled assumptions
  (for example a nominal monthly rate of APR ÷ 12). They are illustrative only.
- Learning-event delivery is recorded and retried on transient failures, but the
  platform remains the authoritative source of official cohort metrics. FinLab does not
  compute official metrics locally.
