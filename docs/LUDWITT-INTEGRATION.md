# FinLearnersLab — Ludwitt integration

Status: **OAuth sign-in implemented and deployed.** The app is registered; the
client id is `le_341a97f778fba1030b0466`.

---

## 1. What the platform actually is

This document was originally written against a specification describing a JWT
launch and a learning-events API. **The real platform is different**, and the
difference is worth stating plainly because it changed what could be built.

Ludwitt is an OAuth provider with a credits ledger and a hosted data store. Its
entire published surface — from `.ludwitt/openapi.yaml`, fetched from the
platform itself — is:

```
/api/oauth/authorize   /api/oauth/token   /api/oauth/userinfo   /api/oauth/revoke
/api/v1/credits/balance    /api/v1/ai/messages
/api/v1/data/{collection}/{docId}    /api/v1/data/{collection}    /api/v1/data/_meta/usage
```

There is **no learning-events API**. No `lesson_started`, `quiz_submitted`,
`lesson_completed`, or `session_heartbeat`; no `/apps/{app_id}/events`; no
`/apps/{app_id}/metrics`. The developer documentation is vendored in
[`.ludwitt/`](../.ludwitt/) so this can be checked without re-fetching.

The practical consequence: **learners reach FinLearnersLab by signing in with
OAuth**, not by being launched with a token.

## 2. Credentials and configuration

| Value | Where it lives | Notes |
| --- | --- | --- |
| Client ID | `LUDWITT_CLIENT_ID` | `le_341a97f778fba1030b0466`. Not secret — it appears in every authorize URL. |
| Client secret | `LUDWITT_CLIENT_SECRET` | Server-only. Never in git, never in a log, never in the browser. |
| OAuth base | `LUDWITT_OAUTH_BASE` | Defaults to `https://pitchrise.ludwitt.com`. |
| Redirect URI | derived | `${NEXT_PUBLIC_APP_URL}/auth/callback` |

Both credential variables **fall back** to the older names — `LUDWITT_APP_ID` and
`LUDWITT_JWT_SECRET` — so a deployment configured before OAuth existed keeps
working without re-configuration. Prefer the new names for anything fresh.

**The redirect URI is built from `NEXT_PUBLIC_APP_URL`, not from the incoming
request.** Ludwitt requires an exact match against a registered value and
hard-fails a mismatch rather than redirecting, so deriving it from the request
host would silently break on any preview deployment.

Registered redirect URI: `https://finlearnerslab.vercel.app/auth/callback`.
Local sign-in will not work until `http://localhost:3000/auth/callback` is also
registered; use the development launcher instead.

## 3. Scopes

FinLearnersLab requests **`profile` only.**

`credits:read` and `credits:spend` are available and the app is registered for
them, but every figure a learner sees is computed by pure, tested functions —
no AI call is ever made. Asking a learner to grant spending permission the
application cannot use would be requesting power for nothing. `REQUESTED_SCOPES`
in [`src/lib/ludwitt/oauth.ts`](../src/lib/ludwitt/oauth.ts) is one line to change
if that stops being true; existing learners would need to re-authorise.

## 4. The sign-in flow

```
Sign in with Ludwitt
   -> GET /auth/signin          mint state + PKCE verifier, seal into a cookie
   -> Ludwitt consent screen
   -> GET /auth/callback?code&state
        verify state (constant time)
        exchange code server-to-server        <- client_secret never leaves here
        GET /api/oauth/userinfo
        resolve learner by `sub`, create or resume a learning session
   -> /labs
```

### What each step protects

**`/auth/signin`** mints a 32-byte `state` and a PKCE verifier, and seals them
into a cookie as `state.verifier.expiry.hmac`, signed with the client secret,
`httpOnly`, `SameSite=Lax`, path-scoped to `/auth`, ten-minute lifetime.

The signature is the part that matters. `httpOnly` stops a script *reading* a
cookie; it does not stop a network attacker or a sibling subdomain *setting* one.
An attacker-planted `state` that the server then accepted would be exactly the
CSRF that the `state` parameter exists to prevent. There is a test that forges
one and is refused.

Only the S256 challenge is sent — `code_challenge = base64url(sha256(verifier))`.
The verifier never leaves the server.

**`/auth/callback`** compares the returned state with the sealed one in constant
time, exchanges the code over a server-to-server POST, and reads identity from
`/api/oauth/userinfo` rather than from anything the browser supplied. Every
failure — denied consent, missing cookie, forged state, failed exchange, failed
userinfo — lands on the same neutral page with a reason code logged and nothing
shown. The authorization code is never logged.

**Learner identity is keyed on `sub`**, never on email. Email can change on the
platform side; treating it as a key would silently fork a learner's history.

## 5. Identifier format

The platform issues prefixed opaque identifiers — `le_341a97f778fba1030b0466` —
not UUIDs. FinLearnersLab validates them as 8-128 characters of letters, digits,
underscore, and hyphen: a superset of the UUID alphabet, so a UUID stays valid.

The constraint is kept rather than dropped because these values are interpolated
into URLs; a free-form string is how a path separator ends up somewhere it should
not. See [`src/lib/ludwitt/identifiers.ts`](../src/lib/ludwitt/identifiers.ts).

FinLearnersLab's **own** identifiers — the learning-session id in particular —
are still UUIDs and still validated as such.

## 6. Tokens

Stored in `LudwittOAuthToken`, a table of its own so credential material is
isolated from the identity rows read on every request, and so signing out is a
single delete. Never returned to the browser; the session cookie stays opaque and
carries no credential.

**The refresh token is single-use.** Every refresh returns a new one, and
replaying a spent token causes Ludwitt to revoke every token for that (user, app)
pair - an RFC 6749 section 4.1.2 theft mitigation. Anything that refreshes must
persist the new pair.

Sign-out revokes upstream (RFC 7009), forgets the tokens locally, and revokes the
FinLearnersLab session so the cookie cannot be replayed. Learner work is
untouched - signing back in resumes exactly where they left off.

### Development launcher

`/api/dev/launch` still mints a synthetic session for local work, and still
**404s in production**. It exists because local OAuth needs a registered
localhost redirect URI, and because the end-to-end suite must not depend on an
external identity provider.

## 7. The events client, and why it is still here

`src/lib/ludwitt/client.ts`, `transport.ts`, `metrics.ts`, and the
`lesson_started` / `quiz_submitted` / `lesson_completed` / `session_heartbeat`
hooks target `/apps/{app_id}/events` and `/apps/{app_id}/metrics` - **endpoints
this platform does not serve.** Every attempt fails and is recorded as `FAILED`
in `LudwittEventRecord`.

It is retained deliberately, for now:

- It fails **harmlessly**. The domain write always commits first, so no attempt,
  reflection, or progress is ever lost to a delivery failure. That is tested.
- The Week 4 merge bar as originally written asks for event tracking. Until it is
  confirmed that the requirement has been superseded, deleting the only evidence
  that it was implemented would be premature.

**It should not stay indefinitely.** Once the requirement is settled, either
remove it, or repoint it at whatever the programme actually wants. Leaving dead
code that pretends to integrate is worse than either.

## 8. The shared security model

From [`.ludwitt/security.md`](../.ludwitt/security.md) - Ludwitt enforces PKCE
(S256 only), single-use auth codes and refresh tokens with revoke-on-replay,
exact redirect-URI matching, and paid-credit-only spending.

What FinLearnersLab must enforce, and does:

| Obligation | How |
| --- | --- |
| `client_secret` stays server-side | `server-only` module; a client import is a build error, verified |
| Access + refresh tokens treated as secrets | Isolated table, never serialised to the browser, never logged |
| `state` generated and verified per request | 32 random bytes, HMAC-sealed cookie, constant-time comparison |
| PKCE verifier bound to the browser session | Same sealed cookie, ten-minute life, `/auth` path |
| Everything keyed on `sub` | The learner record, the session, and every query |

## 9. Week 4 submission

Still outstanding, and **not invented**:

- Production listing URL - pending the app appearing in the catalogue
- Metrics snapshot - the platform exposes no metrics endpoint for this app tier
- Integration evidence - see [REVIEW-EVIDENCE.md](REVIEW-EVIDENCE.md)

The required PR headings remain, unrenamed:

```
## Ludwitt/Hult app ID

## Production listing URL

## Integration evidence (launch flow + events firing)
```

**Worth raising with the cohort:** the third heading asks for events firing, and
this platform has no events API. The honest evidence is the OAuth sign-in flow
and a learner completing a lab.
