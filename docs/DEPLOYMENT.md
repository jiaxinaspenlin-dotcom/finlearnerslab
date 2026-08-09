# FinLab — Deployment

Status: **not deployed.** Nothing is deployed, pushed, or registered without explicit
approval. This document is the prepared procedure.

Target: **Vercel** (Next.js) + **Neon** (PostgreSQL).

---

## 1. Database — Neon

Neon issues two connection strings, and FinLab uses both, for different jobs.

| Variable | Which string | Used by | Why |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Pooled** (host contains `-pooler`) | The running application | Vercel's serverless functions scale out; direct connections would exhaust Postgres |
| `DIRECT_DATABASE_URL` | **Direct** (unpooled) | `prisma migrate` only | Migrations must not run through a transaction pooler |

`prisma.config.ts` prefers `DIRECT_DATABASE_URL` and falls back to `DATABASE_URL`, so
local development — where only `DATABASE_URL` is set — needs no special handling.

Setup:

1. Create a Neon project and a database.
2. Copy both connection strings.
3. Apply the schema against the **direct** connection:

   ```bash
   DIRECT_DATABASE_URL="<neon-direct-url>" npm run db:deploy
   ```

4. Seed the learning content:

   ```bash
   DIRECT_DATABASE_URL="<neon-direct-url>" npm run db:seed
   ```

`db:deploy` runs `prisma migrate deploy`, which applies committed migrations only. It
never generates, resets, or drops.

## 2. Application — Vercel

Import the repository into Vercel. Framework detection handles Next.js; the defaults
(`npm run build`, output `.next`) are correct.

### Environment variables

Set these in **Project → Settings → Environment Variables**. Enter secrets directly into
Vercel — never into a committed file, never into a chat message.

| Variable | Production value |
| --- | --- |
| `DATABASE_URL` | Neon **pooled** connection string |
| `DIRECT_DATABASE_URL` | Neon **direct** connection string |
| `LUDWITT_ENV` | `production` |
| `LUDWITT_APP_ID` | app UUID from registration |
| `LUDWITT_API_KEY` | production API key from registration |
| `LUDWITT_JWT_SECRET` | production JWT secret from registration |
| `LUDWITT_SANDBOX_API_BASE` | `https://sandbox.api.ludwitt.hult/v1` |
| `LUDWITT_PRODUCTION_API_BASE` | `https://api.ludwitt.hult/v1` |
| `LUDWITT_LAUNCHER_URL` | platform launcher URL, if one is provided |
| `NEXT_PUBLIC_APP_URL` | `https://YOUR-PRODUCTION-DOMAIN` |
| `ENABLE_DEV_LAUNCH` | `false` |

**`ENABLE_DEV_LAUNCH` must be `false`.** If it is `true` while `NODE_ENV` is
`production`, the application refuses to start — by design. That is a guard, not
something to work around.

If a **Preview** environment is used, point it at sandbox credentials with
`LUDWITT_ENV=sandbox`. The sandbox label will be visible in the UI, which is the
intended signal.

### Migrations on deploy

Migrations are **not** run automatically as part of the build. Deliberate: an automatic
migration on every preview build is a good way to damage a production database. Run
`npm run db:deploy` against the direct connection as an explicit step when a release
includes a schema change.

## 3. Pre-deployment checklist

Verify every item before the first production deploy:

- [ ] `npm run build` succeeds from a clean checkout
- [ ] Every environment variable is documented in `.env.example`
- [ ] Migrations apply cleanly to the production database
- [ ] Session cookies are `secure` in production
- [ ] `ENABLE_DEV_LAUNCH=false`, and the dev launch route returns 404 in production
- [ ] `LUDWITT_ENV=production` and production credentials are in place
- [ ] Sandbox and production are provably isolated — no sandbox build reaches production
- [ ] No secrets are committed (`git log -p` scan, plus `.env` confirmed gitignored)
- [ ] `/launch` exists and responds
- [ ] The app icon exists and is reachable at a public square PNG URL
- [ ] The registration description exists and is at least 100 characters
- [ ] Full test suite passes
- [ ] Fresh-clone verification passes

## 4. Post-deployment verification

1. Visit the production URL — the marketing page renders and the disclaimer is visible.
2. Visit `/launch` with no token — the learner-friendly message appears, with no
   cryptographic or internal detail.
3. Visit the dev launch route — it must **404**.
4. Confirm no `LUDWITT_API_KEY` or `LUDWITT_JWT_SECRET` string appears anywhere in the
   client bundle (browser devtools → Sources → search).
5. Perform a real launch from the Ludwitt/Hult launcher and confirm a learning session
   is created.
6. Complete one lab and confirm `lesson_started`, `quiz_submitted`, and
   `lesson_completed` are all recorded as `DELIVERED`.

## 5. Rollback

Vercel keeps previous deployments; promote the last good one from the dashboard.

Database migrations do **not** roll back automatically. Any migration that drops or
rewrites a column needs a considered forward fix, not a revert — write the corrective
migration rather than attempting to undo the applied one.
