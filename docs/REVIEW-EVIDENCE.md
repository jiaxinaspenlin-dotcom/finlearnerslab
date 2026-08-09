# FinLearnersLab — Integration evidence

A checklist for the Week 4 screen recording: one continuous journey showing a
real Ludwitt account signing in and completing a lab.

**Nothing has been recorded yet.**

---

## Read this first

The submission heading asks for "launch flow + events firing". This platform has
**no learning-events API** - see [LUDWITT-INTEGRATION.md](LUDWITT-INTEGRATION.md)
section 1. There are no events to show firing, because none exist to fire.

The honest evidence is:

1. OAuth sign-in with a real Ludwitt account
2. A learning session created and keyed to that account
3. A learner completing a lab, with progress persisted

**Raise the mismatch with the cohort before recording.** Recording something that
looks like event delivery when the platform has no such API would be misleading,
and a reviewer who checks the docs will notice.

## Before you record

- [ ] Deployed and reachable over HTTPS
- [ ] `LUDWITT_ENV=production` and `ENABLE_DEV_LAUNCH=false` in Vercel
- [ ] Migrations applied and content seeded against Neon
- [ ] Signed in to Ludwitt as a **learner test account**, not the developer account
- [ ] **Close anything showing a secret**: `.env`, Vercel settings, the terminal
      you registered from, any password manager
- [ ] Browser devtools **closed** - the Network tab shows the `Authorization`
      header on the token exchange and the `code` in the callback URL

## Must never appear on screen

| Do not show | Why |
| --- | --- |
| `LUDWITT_CLIENT_SECRET` | Anyone with it can impersonate the app and obtain tokens for any learner who authorises |
| An access or refresh token | Session-grade credentials, good for an hour and thirty days respectively |
| The `?code=` in the callback URL | A one-time authorization code |
| Any `Authorization` header | Contains a bearer token |
| A learner's email | Personal data; it is shown on `/labs`, so use a test account |
| `.env`, Vercel settings, a terminal with credentials | Same reasons |

The address bar shows `/auth/callback?code=…&state=…` for a moment during the
redirect. It resolves to `/labs` immediately, so let it pass rather than pausing
there - and trim that frame if your recorder captures a still of it.

---

## The recording

### 1. Arrive signed out
- [ ] Open the production URL
- [ ] Show the homepage: the four labs, the learning loop, the disclaimer
- [ ] Show **Sign in with Ludwitt to start learning**

### 2. Sign in
- [ ] Click it
- [ ] Show Ludwitt's consent screen - it names the app and the `profile` scope
- [ ] Approve

### 3. The session exists
- [ ] You land on `/labs` with your own progress: 0 of 4 labs
- [ ] Your Ludwitt account is shown as signed in
- [ ] **No "Ludwitt Sandbox" badge** - its absence is the proof this is production

### 4. Complete a lab
- [ ] Open **Lab 01 - Build a Budget**
- [ ] Show the objectives and the concept section
- [ ] Fill the allocation; the running total updates as you type
- [ ] **Submit decision**
- [ ] Show the result: summary, figures, the allocation chart
- [ ] Scroll through **Why this matters**
- [ ] Open **What this calculation assumes**
- [ ] Change one number and submit again - show the attempt count rising, and
      that retrying costs nothing
- [ ] Write and save a reflection; show the line saying it is private
- [ ] **Mark this lab complete**

### 5. Progress persisted
- [ ] Return to `/labs`: 1 of 4 complete
- [ ] Open **Progress** - the personal record, with no ranking or comparison
- [ ] Optionally **Finance Brain**, showing concepts now marked *Practised*

### 6. Persistence across a session (optional but convincing)
- [ ] Sign out
- [ ] Sign in again
- [ ] Show the completed lab still complete - progress is keyed to the Ludwitt
      account, not the browser

### 7. Database evidence (optional)

If you want to show the data behind it:

```sql
-- Learners and sessions. No credentials are stored in either table.
SELECT li."ludwittUserId", ls."launchedAt", ls."lastActiveAt"
FROM ludwitt_identities li
JOIN learning_sessions ls ON ls."userId" = li."userId"
ORDER BY ls."launchedAt" DESC
LIMIT 10;

-- Completion.
SELECT l.slug, lp."startedAt", lp."completedAt"
FROM lab_progress lp JOIN labs l ON l.id = lp."labId"
ORDER BY lp."updatedAt" DESC
LIMIT 10;
```

Do **not** show `ludwitt_oauth_tokens` - it contains live credentials.

---

## After recording

- [ ] Watch it back at full size; confirm no credential is legible in any frame
- [ ] Check the first frame and the thumbnail - recorders often start early
- [ ] Note the timestamps, so the recording and the database agree

## Week 4 submission

Required headings, unrenamed:

```
## Ludwitt/Hult app ID

## Production listing URL

## Integration evidence (launch flow + events firing)
```

| Heading | Value |
| --- | --- |
| App ID | `le_341a97f778fba1030b0466` |
| Production listing URL | **PENDING** |
| Integration evidence | The recording above, plus a note that the platform provides no events API |
