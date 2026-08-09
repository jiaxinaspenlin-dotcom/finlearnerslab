# FinLearnersLab — Ludwitt/Hult registration

**Status: NOT REGISTERED.** This document holds the final, approved metadata so it
can be entered once, consistently, when registration is authorised.

Values marked **PENDING** genuinely do not exist yet. They are not guesses and must
not be invented — each one only becomes real at the deployment step named beside it.

---

## 1. The values to enter

| Field | Value |
| --- | --- |
| `title` | `FinLearnersLab` |
| `topic` | `Personal finance and financial literacy` |
| `description` | See §2 below (766 characters) |
| `icon_url` | **PENDING** — `https://<production-domain>/icon-512.png` once deployed |
| `launch_url` | **PENDING** — `https://<production-domain>/launch` once deployed |
| `repo_url` | `https://github.com/jiaxinaspenlin-dotcom/finlearnerslab` |

## 2. Description

Exactly as it should be submitted:

```
FinLearnersLab is an interactive financial-literacy application where learners build
understanding by making decisions inside realistic simulations rather than by
reading alone. Four labs cover budgeting, emergency funds and financial
resilience, the cost of debt and how APR works, and introductory saving and
investing concepts including compounding, time horizon, and diversification.
Each lab presents a concept, puts the learner in a concrete situation, and
responds to their decision with deterministic figures and an explanation of the
tradeoffs it created, followed by a private written reflection. A companion
concept map shows how the ideas connect across labs. FinLearnersLab is educational and
does not provide individualized financial, investment, tax, or legal advice.
```

766 characters — comfortably above the 100-character minimum.

**What it deliberately does not claim.** No personalised financial advice, no
financial planning, no investment recommendations, no guaranteed learning outcomes,
and no AI-powered advice — FinLearnersLab contains no such feature, and every figure a
learner sees is computed by tested deterministic functions rather than generated.

## 3. Values that become real later

| Value | Becomes real when | Where it then goes |
| --- | --- | --- |
| Production domain | Vercel deployment succeeds | `NEXT_PUBLIC_APP_URL`, `launch_url`, `icon_url` |
| Repository URL | ✅ created | `https://github.com/jiaxinaspenlin-dotcom/finlearnerslab` |
| `app_id` | ✅ issued | `LUDWITT_APP_ID` in Vercel and `.env` — a prefixed id such as `le_…`, not a UUID |
| `api_key` | Registration returns HTTP 201 | `LUDWITT_API_KEY` in Vercel (never committed) |
| `jwt_secret` | Registration returns HTTP 201 | `LUDWITT_JWT_SECRET` in Vercel (never committed) |
| Production listing URL | The app appears in the Ludwitt catalogue | Week 4 submission |
| Metrics snapshot | `GET /apps/{app_id}/metrics` is called against production | Week 4 submission |

**Never paste `api_key` or `jwt_secret` into a chat, an issue, a commit, or a
screenshot.** They go directly into Vercel's environment settings and a local
`.env`, both of which are outside version control.

## 4. The registration request

Registration may be a portal form or the documented API call; both take the same
values. If the API is used:

```
POST https://api.ludwitt.hult/v1/developer/apps
Authorization: Bearer {developer_api_key}
Content-Type: application/json
```

```json
{
  "title": "FinLearnersLab",
  "description": "…the description from §2…",
  "topic": "Personal finance and financial literacy",
  "icon_url": "https://<production-domain>/icon-512.png",
  "launch_url": "https://<production-domain>/launch",
  "repo_url": "https://github.com/jiaxinaspenlin-dotcom/finlearnerslab"
}
```

Success is **HTTP 201**, returning `app_id`, `api_key`, and `jwt_secret`.

## 5. Icon

| Asset | Path | Purpose |
| --- | --- | --- |
| Source | `public/icon.svg` | Editable original |
| Registration icon | `public/icon-512.png` | 512×512 — the `icon_url` target |
| Web icon | `public/icon-192.png` | 192×192 |
| Apple touch icon | `src/app/apple-icon.png` | 180×180 |
| Favicon | `src/app/icon.svg` | Next.js file convention |
| Social preview | `src/app/opengraph-image.png` | 1200×630 |

Regenerate the raster assets after editing the SVG:

```bash
npm run assets:generate
```

The mark is a laboratory flask containing three ascending bars — financial
experiments. Deliberately not a bank mark, not a candlestick or ticker, and not a
bare dollar sign: the subject is the method, not currency.

## 6. Pre-registration checklist

Everything here is verified before registration is attempted:

- [x] Production build succeeds with `ENABLE_DEV_LAUNCH=false`
- [x] `/launch` exists and refuses an invalid token safely
- [x] The development launcher returns 404 in production
- [x] Description is over 100 characters and claims nothing untrue
- [x] Square PNG icon exists at 512×512
- [x] No secret is committed, and none reaches the browser bundle
- [ ] Production domain exists — **PENDING deployment**
- [ ] Public icon URL resolves — **PENDING deployment**
- [x] Repository URL exists
