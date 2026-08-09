# FinLearnersLab — Ludwitt registration

Status: **registered.** Client id `le_341a97f778fba1030b0466`.

Values still marked **PENDING** genuinely do not exist yet. They are not guesses.

---

## 1. What is registered

| Field | Value |
| --- | --- |
| Title | `FinLearnersLab` |
| Topic | `Personal finance and financial literacy` |
| Client ID | `le_341a97f778fba1030b0466` |
| Client secret | issued once; lives in `LUDWITT_CLIENT_SECRET`, never in git |
| Redirect URI | `https://finlearnerslab.vercel.app/auth/callback` |
| Scopes registered | `profile`, `credits:read`, `credits:spend` |
| Scopes requested | **`profile` only** - see below |
| Tier | Bring-your-own-backend (BYOB), 70% engineer revenue share |
| Repository | `https://github.com/jiaxinaspenlin-dotcom/finlearnerslab` |
| Icon | `https://finlearnerslab.vercel.app/icon-512.png` |
| Production listing URL | **PENDING** - once the app appears in the catalogue |

### Why only `profile`

The app is registered for `credits:read` and `credits:spend`, but requests
neither. FinLearnersLab computes every figure with pure, tested functions and
makes no AI calls, so there is nothing to bill. Requesting spend permission the
application cannot use would be asking a learner for power we have no use for.

This also means the 70% revenue share has nothing to earn against today. That is
a product decision, not an oversight: adding an AI feature purely to create a
billable event would make the product worse.

## 2. Description

Submitted description (766 characters):

```
FinLearnersLab is an interactive financial-literacy application where learners
build understanding by making decisions inside realistic simulations rather than
by reading alone. Four labs cover budgeting, emergency funds and financial
resilience, the cost of debt and how APR works, and introductory saving and
investing concepts including compounding, time horizon, and diversification.
Each lab presents a concept, puts the learner in a concrete situation, and
responds to their decision with deterministic figures and an explanation of the
tradeoffs it created, followed by a private written reflection. A companion
concept map shows how the ideas connect across labs. FinLearnersLab is
educational and does not provide individualized financial, investment, tax, or
legal advice.
```

**What it deliberately does not claim.** No personalised financial advice, no
financial planning, no investment recommendations, no guaranteed learning
outcomes, and no AI-powered advice - the application contains no such feature.

## 3. Where the credentials go

| Value | Local `.env` | Vercel (Production) |
| --- | --- | --- |
| Client ID | `LUDWITT_CLIENT_ID` | same |
| Client secret | `LUDWITT_CLIENT_SECRET` | same, marked Sensitive |

Both fall back to `LUDWITT_APP_ID` / `LUDWITT_JWT_SECRET`, which is how the
current deployment is configured. Either naming works.

**Never paste the client secret into a chat, an issue, a commit, or a
screenshot.** It goes directly into Vercel's environment settings and a local
`.env`, both outside version control.

## 4. Icon

| Asset | Path | Purpose |
| --- | --- | --- |
| Source | `public/icon.svg` | Editable original |
| Registration icon | `public/icon-512.png` | 512x512 |
| Web icon | `public/icon-192.png` | 192x192 |
| Apple touch icon | `src/app/apple-icon.png` | 180x180 |
| Favicon | `src/app/icon.svg` | Next.js file convention |
| Social preview | `src/app/opengraph-image.png` | 1200x630 |

Regenerate the rasters after editing the SVG:

```bash
npm run assets:generate
```

The mark is a laboratory flask containing three ascending bars - financial
experiments. Deliberately not a bank mark, not a candlestick or ticker, and not a
bare dollar sign: the subject is the method, not currency.

## 5. To add later

**A localhost redirect URI**, if you want to test the real OAuth flow locally:
`http://localhost:3000/auth/callback`. Until then, `/api/dev/launch` covers local
development and the end-to-end suite.

**More scopes**, only if the product genuinely gains a feature that needs them.
Changing `REQUESTED_SCOPES` requires existing learners to re-authorise.
