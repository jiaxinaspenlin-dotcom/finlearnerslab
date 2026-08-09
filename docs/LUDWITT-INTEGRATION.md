# FinLearnersLab — Ludwitt/Hult integration

Status: **implemented (Stage 2B).** Not registered, not deployed.

This document is the specification for FinLearnersLab's integration with the Ludwitt/Hult
learning platform. Everything below is implemented and covered by automated tests
except app registration itself, which awaits explicit approval.

---

## 1. Environments

| | Development | Production |
| --- | --- | --- |
| `LUDWITT_ENV` | `sandbox` | `production` |
| API base | `https://sandbox.api.ludwitt.hult/v1` | `https://api.ludwitt.hult/v1` |
| Credentials | sandbox `app_id` / `api_key` / `jwt_secret` | production set |
| Visible label | **"Ludwitt Sandbox"** shown in the UI | none |
| `ENABLE_DEV_LAUNCH` | may be `true` | forced `false`; startup fails otherwise |

**`LUDWITT_ENV` is the only input to this decision.** `NODE_ENV` is never consulted.
Any value other than exactly `sandbox` or `production` — including empty — fails
startup. There is no default and no fallback.

Both base URLs are environment-configurable. The documented `.hult` hostnames do not
currently resolve in public DNS, so a corrected host can be supplied without a code
change. Automated tests never contact either.

## 2. Authentication

| Direction | Mechanism |
| --- | --- |
| FinLearnersLab → Ludwitt | `Authorization: Bearer {api_key}` |
| Ludwitt → FinLearnersLab | Launch JWT, HS256, signed with the per-app `jwt_secret` |

Never exposed, logged, or persisted: `api_key`, `jwt_secret`, any `Authorization`
header, any raw launch JWT. No secret is ever prefixed `NEXT_PUBLIC_`.

## 3. App registration

**FinLearnersLab is not registered. Nothing will be registered without explicit approval.**

```
POST {api_base}/developer/apps
```

Required fields: `title`, `description`, `topic`, `launch_url`, `repo_url`, `icon_url`.
The description must be at least 100 characters. Success is **HTTP 201** returning:

```json
{ "app_id": "uuid", "api_key": "secret", "jwt_secret": "secret" }
```

Prepared payload shape:

```json
{
  "title": "FinLearnersLab",
  "description": "…at least 100 characters…",
  "topic": "Personal finance and financial literacy",
  "icon_url": "https://YOUR-PRODUCTION-DOMAIN/icon-512.png",
  "launch_url": "https://YOUR-PRODUCTION-DOMAIN/launch",
  "repo_url": "https://github.com/OWNER/REPO"
}
```

The final wording, icon URL, launch URL, and repository URL are produced in Stage 4.

### Where the returned credentials go

Once issued, they are entered **directly** into a local `.env` and into Vercel's
environment-variable settings — never pasted into chat, never committed.

| Value | Local `.env` | Vercel |
| --- | --- | --- |
| `app_id` | `LUDWITT_APP_ID` | `LUDWITT_APP_ID` |
| `api_key` | `LUDWITT_API_KEY` | `LUDWITT_API_KEY` (all environments) |
| `jwt_secret` | `LUDWITT_JWT_SECRET` | `LUDWITT_JWT_SECRET` (all environments) |

Sandbox credentials go in the local `.env` with `LUDWITT_ENV=sandbox`; production
credentials go in Vercel with `LUDWITT_ENV=production`.

## 4. Launch flow

```
Learner clicks FinLearnersLab in the Ludwitt/Hult launcher
   → https://YOUR-PRODUCTION-DOMAIN/launch?token={JWT}
   → FinLearnersLab validates the JWT server-side
   → FinLearnersLab extracts user_id, email, app_id
   → FinLearnersLab creates or resumes the learning session
   → FinLearnersLab begins sending learning events
```

Expected payload:

```json
{
  "sub": "user-uuid",
  "email": "user@example.com",
  "app_id": "app-uuid",
  "iat": 1234567890,
  "exp": 1234571490
}
```

### Validation — all of it, server-side

1. A token is required.
2. The HS256 signature is verified.
3. Unsupported algorithms are rejected via an explicit allowlist — `none` and
   RS256-substitution never reach signature checking.
4. Expiry is verified.
5–9. `sub`, `email`, `app_id`, `iat`, and `exp` are each required.
10. `sub` must be a well-formed platform identifier.
11. `app_id` must be a well-formed platform identifier.
12. `app_id` must exactly equal `LUDWITT_APP_ID`.
13. Malformed tokens are rejected.
14. Tokens signed with the wrong secret are rejected.
15. The raw token is never logged.
16. The token is never exposed to client-side code after validation.

Decoding without verifying is not validation and is not done anywhere.

`jose` is used rather than `jsonwebtoken` specifically because it requires an explicit
`algorithms` allowlist, which makes rules 3 and 14 structural rather than conventional.

**Identifier format.** The spec described `app_id` and `sub` as UUIDs; the platform
actually issues prefixed opaque identifiers such as `le_341a97f778fba1030b0466`.
FinLearnersLab therefore validates them as 8–128 characters of letters, digits,
underscore, and hyphen — a superset of the UUID alphabet, so a UUID remains valid.
The constraint is deliberately kept rather than dropped: these identifiers are
interpolated into `/apps/{app_id}/events`, so path and query characters must not
survive. Its own `session_id` really is a UUID and is still validated as one.

Implemented in [`src/lib/ludwitt/jwt.ts`](../src/lib/ludwitt/jwt.ts); the matrix is
covered by [`tests/unit/launch-jwt.test.ts`](../tests/unit/launch-jwt.test.ts).

One behaviour worth recording because it is easy to assume wrongly: **`jose` does not
error on a missing `exp` or `iat`** — it validates `exp` only when the claim is
present. Every required claim is therefore checked explicitly. This was verified
against the library, not recalled.

### After a successful launch

- Resolve or create the internal learner, identified by **`sub`** — never by email.
- Create (or resume, per the 30-minute window) a learning session UUID.
- Store the Ludwitt user UUID, the Ludwitt app ID, the launch timestamp, and the last
  activity timestamp.
- Establish a secure FinLearnersLab session (opaque token, httpOnly cookie, only its SHA-256
  hash stored).
- Redirect the learner into the application.

The raw launch JWT is **not** stored. The learner's email is not exposed publicly and
is not used for marketing.

**Session tokens rotate on resume.** Only the SHA-256 hash of the cookie value is
stored, so the previous token cannot be recovered and re-issued; a resumed session gets
a fresh cookie while keeping the same session UUID (which is what keeps events
correlated). Within one browser this is invisible. Across independent contexts — the
same learner on a phone and a laptop inside the 30-minute window — the earlier device's
cookie stops working and that device must relaunch. See the known limitations in the
README.

### When a launch fails

The learner sees one clear message:

> **Launch FinLearnersLab from Ludwitt/Hult.**

If `LUDWITT_LAUNCHER_URL` is configured, a link back to the platform is included. No
cryptographic detail, claim detail, or internal error text is ever shown. Internally,
failures are recorded as a **reason code only** — `MISSING_TOKEN`, `MALFORMED`,
`BAD_SIGNATURE`, `EXPIRED`, `MISSING_CLAIM`, `INVALID_UUID`, `APP_ID_MISMATCH` — with
the token itself never included.

## 5. Learning Events API

```
POST {api_base}/apps/{app_id}/events
Authorization: Bearer {api_key}
Content-Type: application/json
```

```json
{
  "event": "lesson_started | lesson_completed | quiz_submitted | session_heartbeat",
  "user_id": "uuid",
  "session_id": "uuid",
  "metadata": {}
}
```

`event`, `user_id`, and `session_id` are required; `metadata` is optional. Success is
**HTTP 202**.

**Only these four event names exist.** FinLearnersLab does not invent custom names.

### FinLearnersLab's event mapping

| When | Event | Metadata |
| --- | --- | --- |
| A learner opens a lab | `lesson_started` | `{ lab_id }` |
| A learner submits the main scenario | `quiz_submitted` | `{ lab_id, scenario_id, attempt }` |
| A learner completes the lab | `lesson_completed` | `{ lab_id }` |
| Every 60s while genuinely active | `session_heartbeat` | `{}` |

`user_id` is always the JWT `sub`. `session_id` is always the current FinLearnersLab learning
session UUID. Both are resolved server-side from the session cookie.

### Heartbeat discipline

Heartbeats fire every 60 seconds while a session is genuinely active, and **stop** on:
session end, lab completion, logout, an invalid launch, loss of authentication, and a
hidden or stale background tab. An absolute cap prevents an abandoned tab beating
indefinitely.

### The qualifying event

The merge bar requires at least one **non-heartbeat** event to land per learning
session. FinLearnersLab's reliable qualifying event is **`quiz_submitted`**, because no lab can
be completed without at least one required scenario submission — a rule enforced on the
server, not in the UI.

## 6. The client

Implemented in [`src/lib/ludwitt/client.ts`](../src/lib/ludwitt/client.ts) (persistence)
over [`transport.ts`](../src/lib/ludwitt/transport.ts) (HTTP). They are separate so the
retry, timeout, and status rules can be tested without a database.

One server-only module:

```ts
sendLudwittEvent({ event, userId, sessionId, metadata })
```

- `import "server-only"` — importing it from a client component is a build error.
- Reads the API key and app ID from the validated environment.
- Selects the base URL from `LUDWITT_ENV`.
- Validates the event name against the four-value enum and both IDs as UUIDs.
- Sets the `Authorization: Bearer` header server-side.
- Treats **202 and only 202** as delivered.
- 5-second timeout. At most 2 retries, on network errors and 5xx only — never on 4xx.
- Catches network failures; a platform outage never breaks the learner's flow.
- Records the outcome in `LudwittEventRecord`.
- Never logs the API key, the `Authorization` header, the JWT secret, or a raw JWT.

`import "server-only"` is not a convention here — it was verified: importing the client
from a Client Component fails `next build` with a non-zero exit code.

Browser code never calls Ludwitt. The correct path is always:

```
browser interaction → FinLearnersLab route handler → validate FinLearnersLab session
   → persist learner activity → FinLearnersLab server sends the Ludwitt event
```

## 7. Event delivery records

`LudwittEventRecord` is the integration evidence:

`id`, `learningSessionId`, `eventType`, `metadata`, `deliveryStatus`
(`PENDING` / `DELIVERED` / `FAILED`), `attemptCount`, `lastHttpStatus`, `createdAt`,
`deliveredAt`.

It never stores an API key, a JWT secret, an `Authorization` header, or a raw launch
JWT. `metadata` holds only what was sent: `lab_id`, `scenario_id`, `attempt`.

## 8. Metrics API

```
GET {api_base}/apps/{app_id}/metrics[?as_of=<ISO-8601>]
Authorization: Bearer {api_key}
```

```json
{ "unique_users": 0, "qualified_users": 0 }
```

Both values are validated as integers; a malformed response is rejected safely rather
than displayed. `as_of` is URL-encoded.

**Ludwitt/Hult is the authoritative source for official cohort metrics.** FinLearnersLab does
not compute them locally. The client is server-only and exists so the required snapshot
evidence can be captured later.

## 9. Development launcher

Development must be possible before registration exists, so a **development-only**
route can mint a valid synthetic HS256 launch JWT.

It is available only when **both** hold:

- `NODE_ENV !== "production"`, **and**
- `ENABLE_DEV_LAUNCH === "true"`

In production the route fails closed, and the application refuses to start at all if
`ENABLE_DEV_LAUNCH` is `true` while `NODE_ENV` is `production`. It uses synthetic UUIDs
and reserved `@example.com` test addresses. Tests assert it cannot work in production.

This is a development affordance, **not** a production backdoor.

## 10. Week 4 submission

The following do not exist yet and will not be invented:

- Ludwitt/Hult app ID
- Production listing URL
- Promotion channels used
- Metrics API snapshot date
- Integration evidence

The cohort PR must carry exactly these headings, unrenamed:

```
## Ludwitt/Hult app ID

## Production listing URL

## Integration evidence (launch flow + events firing)
```

No cohort submission PR is opened until the app is registered, the production listing
exists, and that step is explicitly approved.
