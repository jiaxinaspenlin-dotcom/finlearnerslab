# FinLearnersLab — Deployment

Status: **deployed.** Vercel is live and Neon is migrated and seeded. This is the
procedure, kept current so it can be repeated for a fresh environment.

Target: **Vercel** (Next.js) + **Neon** (PostgreSQL).

---

## 0. Order of operations

The order matters, because several values only exist once an earlier step finishes:

```
Neon project → GitHub repository → Vercel import → environment variables
   → first deploy (produces the production domain)
   → update NEXT_PUBLIC_APP_URL → redeploy
   → migrations + seed against Neon
   → register with Ludwitt (needs the domain for launch_url and icon_url)
   → add the returned app_id / api_key / jwt_secret → redeploy
   → verify → record evidence
```

A first deploy will succeed with a placeholder `NEXT_PUBLIC_APP_URL` and synthetic
Ludwitt values; it simply cannot accept a real launch until the real credentials are
in place. That is the intended sequence, not a workaround.

---

## 1. Database — Neon

Neon issues two connection strings and FinLearnersLab uses both, for different jobs.

| Variable | Which string | Used by | Why |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Pooled** (host contains `-pooler`) | The running application | Vercel scales out; direct connections would exhaust Postgres |
| `DIRECT_DATABASE_URL` | **Direct** (unpooled) | `prisma migrate` only | Migrations must not run through a transaction pooler |

`prisma.config.ts` prefers `DIRECT_DATABASE_URL` and falls back to `DATABASE_URL`, so
local development — where only `DATABASE_URL` is set — needs no special handling.
Nothing in the application code assumes a local database: the connection string is the
only input, and the adapter is the same in every environment.

**Steps**

1. Create a Neon project and database.
2. Copy both connection strings.
3. Apply the schema, against the **direct** connection:

   ```bash
   DIRECT_DATABASE_URL="<neon-direct-url>" npm run db:deploy
   ```

4. Seed the authored content:

   ```bash
   DIRECT_DATABASE_URL="<neon-direct-url>" npm run db:seed
   ```

`db:deploy` runs `prisma migrate deploy`, which applies committed migrations only — it
never generates, resets, or drops. The seed is idempotent and upserts by slug, so it is
safe on every release.

**Expected result:** 4 labs and 6 scenarios, and zero learners.

---

## 2. Repository — GitHub

```bash
git remote add origin https://github.com/jiaxinaspenlin-dotcom/finlearnerslab.git
git push -u origin main
```

The repository must be **public** for `repo_url` in the Ludwitt registration.

Before pushing, confirm the working tree is clean and `.env` is untracked:

```bash
git status --porcelain     # expect no output
git check-ignore -v .env   # expect a match
```

---

## 3. Application — Vercel

Import the repository. Framework detection handles Next.js and the defaults
(`npm run build`, output `.next`) are correct. No build-command override is needed.

`npm run build` is `prisma generate && next build`. The Prisma client is generated
code and is gitignored, so the build has to produce it — Vercel runs the build script
and nothing else, and without this the build fails with `Module not found:
@/generated/prisma/client`.

### Environment variables

Set these in **Project → Settings → Environment Variables**, scoped to **Production**.
Enter secrets directly into Vercel — never into a committed file, never into a chat
message, never into a screenshot.

| Variable | Production value |
| --- | --- |
| `DATABASE_URL` | Neon **pooled** connection string |
| `DIRECT_DATABASE_URL` | Neon **direct** connection string |
| `LUDWITT_ENV` | `production` |
| `LUDWITT_CLIENT_ID` | `le_341a97f778fba1030b0466` (or `LUDWITT_APP_ID`, which it falls back to) |
| `LUDWITT_CLIENT_SECRET` | the secret issued at registration (or `LUDWITT_JWT_SECRET`) |
| `LUDWITT_OAUTH_BASE` | `https://pitchrise.ludwitt.com` (default; may be omitted) |
| `LUDWITT_SANDBOX_API_BASE` | `https://sandbox.api.ludwitt.hult/v1` |
| `LUDWITT_PRODUCTION_API_BASE` | `https://api.ludwitt.hult/v1` |
| `LUDWITT_LAUNCHER_URL` | platform launcher URL, if one is provided (optional) |
| `NEXT_PUBLIC_APP_URL` | `https://<production-domain>` |
| `ENABLE_DEV_LAUNCH` | `false` |

`TEST_DATABASE_URL` is **not** set in production — it exists only for local test runs.

**`ENABLE_DEV_LAUNCH` must be `false`.** If it is `true` while `NODE_ENV` is
`production`, the application refuses to start. That is a guard, not something to work
around.

### Preview environments

If Preview deployments are used, point them at **sandbox** credentials with
`LUDWITT_ENV=sandbox` and a separate Neon branch. The "Ludwitt Sandbox" badge will be
visible in the UI, which is the intended signal — its absence in production is what
makes a recording verifiably production.

### After the first deploy

Vercel assigns the production domain. Then:

1. Update `NEXT_PUBLIC_APP_URL` to that domain.
2. Redeploy so metadata, `robots.txt`, and the sitemap resolve against the real host.
3. Confirm `https://<domain>/icon-512.png` loads — that URL becomes `icon_url`.

### Migrations on deploy

Migrations are **not** run automatically as part of the build. Deliberate: an automatic
migration on every preview build is a good way to damage a production database. Run
`npm run db:deploy` against the direct connection as an explicit step whenever a
release includes a schema change.

---

## 4. Pre-deployment checklist

| Check | Status |
| --- | --- |
| `npm run build` succeeds from a clean checkout | ✅ verified |
| Every environment variable documented in `.env.example` | ✅ |
| Migrations apply cleanly | ✅ applied to Neon; content seeded |
| Session cookies `Secure` in production | ✅ |
| `ENABLE_DEV_LAUNCH=false`, dev route 404s in production | ✅ verified by test |
| Sandbox and production provably isolated | ✅ verified by test |
| No secrets committed | ✅ verified by scan |
| `/launch` exists and refuses invalid tokens safely | ✅ |
| Icon exists at a square 512×512 PNG | ✅ `public/icon-512.png` |
| Registration description ≥100 characters | ✅ 766 |
| Full test suite passes | ✅ |
| Fresh-clone verification passes | ✅ |

---

## 5. Post-deployment verification

1. Visit the production URL — the homepage renders and the disclaimer is visible.
2. Visit `/launch` with no token — the learner-friendly message appears, with no
   cryptographic or internal detail.
3. Visit `/api/dev/launch` — it must **404**.
3a. Click **Sign in with Ludwitt** — it must reach `pitchrise.ludwitt.com`, and
    consent must land you on `/labs` with a session.
4. Confirm no `LUDWITT_API_KEY` or `LUDWITT_JWT_SECRET` appears anywhere in the client
   bundle (devtools → Sources → search).
5. Confirm the **"Ludwitt Sandbox" badge is absent**.
6. Check `/robots.txt` disallows `/labs`, `/progress`, `/finance-brain`, `/launch`.
7. Perform a real launch from Ludwitt/Hult and confirm a session is created.
8. Complete one lab and confirm `lesson_started`, `quiz_submitted`, and
   `lesson_completed` are all recorded as `DELIVERED` with `lastHttpStatus = 202`.

Then follow [REVIEW-EVIDENCE.md](REVIEW-EVIDENCE.md) to record the integration
evidence.

---

## 6. Rollback

Vercel keeps previous deployments; promote the last good one from the dashboard.

Database migrations do **not** roll back automatically. A migration that drops or
rewrites a column needs a considered forward fix — write the corrective migration
rather than attempting to undo the applied one.
