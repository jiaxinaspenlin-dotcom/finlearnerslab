# FinLearnersLab — Integration evidence

A checklist for the Week 4 screen recording, which has to show one continuous
journey: a real Ludwitt launch producing a real learning session and real events.

**Nothing here has been recorded yet** — the recording is only possible once
FinLearnersLab is registered and deployed.

---

## Before you record

- [ ] FinLearnersLab is deployed and reachable over HTTPS
- [ ] `LUDWITT_ENV=production` and `ENABLE_DEV_LAUNCH=false` in Vercel
- [ ] The app appears in the Ludwitt/Hult catalogue
- [ ] You are signed in to Ludwitt/Hult as a learner, not as the developer
- [ ] Migrations applied and content seeded against the production database
- [ ] **Close anything showing a secret**: your `.env`, Vercel's environment
      settings, the terminal you registered from, and any password manager
- [ ] Browser devtools **closed** — the Network tab shows `Authorization` headers
      and the launch token in the request URL

## Must never appear on screen

| Do not show | Why |
| --- | --- |
| The raw launch JWT | It is a bearer credential until it expires |
| `LUDWITT_API_KEY` | It authenticates every event FinLearnersLab sends |
| `LUDWITT_JWT_SECRET` | It would let anyone forge a launch |
| Any `Authorization` header | Contains the API key |
| A learner's email | Personal data; it is on `/labs`, so use a test account |
| `.env`, Vercel settings, or a terminal with credentials | Same reasons |

The address bar shows `…/launch?token=…` for a moment during the redirect. It
resolves to `/labs` immediately, so let it pass rather than pausing there — and if
your recorder captures a still of it, trim that frame.

---

## The recording

### 1. The listing
- [ ] Ludwitt/Hult catalogue showing **FinLearnersLab**, its icon, and its description

### 2. Launch
- [ ] Click **Launch** from within Ludwitt/Hult
- [ ] The browser lands on FinLearnersLab — do not type the URL by hand; the point is that
      the platform launched it

### 3. The session exists
- [ ] `/labs` renders with the learner's own progress
- [ ] **No "Ludwitt Sandbox" badge** — its absence is the proof this is production

### 4. Open a lab → `lesson_started`
- [ ] Open **Lab 01 — Build a Budget**
- [ ] Objectives and concept visible

### 5. Submit a decision → `quiz_submitted`
- [ ] Fill the allocation; the running total updates
- [ ] Press **Submit decision**

### 6. Feedback
- [ ] Result summary, figures, and the allocation chart appear
- [ ] Scroll through **Why this matters**
- [ ] Open **What this calculation assumes**

### 7. Reflection
- [ ] Type a short reflection and save it
- [ ] "Reflection saved" appears
- [ ] Show the line stating it is private and never sent to Ludwitt/Hult

### 8. Complete → `lesson_completed`
- [ ] Press **Mark this lab complete**
- [ ] "Lab complete" appears with the summary
- [ ] Return to `/labs` and show progress updated to 1 of 4

### 9. Event evidence
Show that the three events were delivered. Any one of these is enough:

- [ ] The Ludwitt developer dashboard, if it lists received events, **or**
- [ ] A `LudwittEventRecord` query (below), **or**
- [ ] Ludwitt's metrics endpoint reflecting the activity

```sql
-- Delivery evidence. Contains no credentials — the table stores only the event
-- type, the metadata sent, and the outcome.
SELECT "eventType", "deliveryStatus", "lastHttpStatus", "attemptCount", "createdAt"
FROM ludwitt_event_records
ORDER BY "createdAt" DESC
LIMIT 20;
```

Expect `lesson_started`, `quiz_submitted`, and `lesson_completed`, each
`DELIVERED` with `lastHttpStatus = 202`, plus `session_heartbeat` rows if the
session ran past a minute.

### 10. Metrics snapshot (optional but useful)
- [ ] `GET /apps/{app_id}/metrics` returning `unique_users` and `qualified_users`
- [ ] **Redact or crop the `Authorization` header** if you use a terminal
- [ ] Note the date and time — the submission asks for a snapshot date

---

## After recording

- [ ] Watch it back at full size and confirm no credential is legible in any frame
- [ ] Check thumbnails and the first frame — recorders often start early
- [ ] Note the exact `lesson_started` / `quiz_submitted` / `lesson_completed`
      timestamps, so the recording and the event log can be cross-checked

## Week 4 submission

The cohort PR must carry exactly these headings, unrenamed:

```
## Ludwitt/Hult app ID

## Production listing URL

## Integration evidence (launch flow + events firing)
```

Each value comes from a step above. None of them exists yet.
