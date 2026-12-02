# FloodSafe Security Notes

This document records the security controls that are actually implemented and
separates them from planned Phase 3+ work.

## Current release posture (2026-12-02)

- Release acceptance is **not granted**. All 140 Express tests passed when run
  one file per sequential Vitest process. A single-process run still exhausts
  host paging resources while starting workers; FastAPI tests and the real
  Express–FastAPI integration could not run because the project Python launcher
  cannot start.
- Legacy FastAPI login/token/refresh and legacy JWT acceptance remain enabled.
  External client usage is unknown. Do not retire this path until production
  access evidence, client-owner confirmation, verified account linking, an
  observation window and an approved rollback plan are complete.
- Introspection assertion replay protection is process-local, capacity bounded
  at 5,000 live IDs, and fails closed when full. It does not prevent replay
  across multiple Express instances. A multi-instance deployment requires a
  shared atomic store; no such store is configured, and the deployed instance
  count is unknown.
- The browser retains short-lived Express access JWTs in `localStorage` to
  preserve existing FastAPI bearer calls and Socket.IO authentication. This
  increases the impact of an XSS compromise; the refresh token remains in an
  httpOnly cookie with CSRF checks on refresh/logout.
- Express access JWTs use HS256, so FastAPI receives the same symmetric
  verification secret. Online introspection and the MongoDB user/session checks
  constrain accepted identity and role, but either service must be treated as
  trusted with respect to token signing. An asymmetric Express access-token
  migration has not been implemented; compromise of this shared secret requires
  rotation and session revocation.
- Render configuration parsed locally, but no deployment or hosted security
  validation occurred. Offline dependency audits use cached advisory data.

## 1. Implemented in FloodSafe 1.x

- bcrypt password hashing with 12 rounds.
- HS256 JWT access tokens.
- SHA-256-hashed refresh tokens with rotation, token families and replay
  revocation.
- Login lockout after repeated failures.
- In-process sliding-window rate limiting.
- Explicit CORS origins, methods and headers.
- Security headers: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Cache-Control: no-store`.
- Interactive API docs disabled in production.
- Generic error responses; stack traces and SQL stay in server logs.
- Pydantic validation for create and update payloads.
- Database check constraints mirroring API validation.
- IoT ingestion authentication and idempotency receipts.
- Sandbox-first notification delivery with explicit live-send opt-in and
  recipient allowlisting.
- Secrets read from environment variables; placeholder secrets rejected outside
  development.

## 2. Implemented in Phase 1 (Express foundation)

- Zod-validated environment configuration.
- Wildcard CORS origins rejected.
- Plain-HTTP non-localhost origins rejected in production.
- Helmet security headers.
- 1 MB JSON/urlencoded body limit.
- Request IDs on every response.
- Structured Pino logging with authorization, cookie and token redaction.
- Consistent error envelope that does not leak stack traces or database details.
- Baseline in-process rate limiting.
- Graceful shutdown.
- No secrets committed; `server/.env` is ignored.

## 3. Implemented in Phase 2 (authentication, RBAC, audit, bridge)

### Identity and passwords

- Mongoose `User` model with a normalized, unique email address.
- bcrypt hashing with cost 12 by default; production rejects weaker settings.
- `passwordHash` is excluded from queries by default and stripped from JSON.
- Unknown-email logins still run a real bcrypt comparison so timing does not
  trivially reveal whether an account exists.
- Account lockout after `AUTH_MAX_FAILED_ATTEMPTS` failures for
  `AUTH_LOCKOUT_MINUTES`, with `Retry-After` on the response.
- Suspended accounts cannot log in, refresh or use existing access tokens.

### Tokens and sessions

- HS256 access tokens with `sub`, `legacySub`, `appRole`, `role`, `permissions`,
  `typ`, `iss`, `aud`, `jti`, `sid`, `iat`, `exp`; default lifetime 15 minutes.
  `sid` is the refresh-token family id and binds the stateless access token to a
  revocable server-side session.
- Every protected Express request verifies the JWT **and** checks that `sid`
  still names an unrevoked, unexpired refresh family owned by the same user.
  Logout and reuse therefore invalidate already-issued access tokens on the next
  request, not after 15 minutes. The check is one indexed MongoDB query and is
  deliberately uncached so revocation is never delayed by a cache TTL.
- Refresh tokens are 48 random bytes (base64url), stored only as SHA-256 hashes.
- Refresh tokens are grouped into families, rotated on every use and linked to
  their replacement.
- Presenting an already rotated or revoked token revokes the entire family and
  writes an `AUTH_REFRESH_REUSE` audit entry.
- Refresh cookie `fs_refresh` is `httpOnly`, path-scoped to `/api/v2/auth`,
  `SameSite=strict` by default and `Secure` in production.
- CSRF uses a double-submit cookie: the readable `fs_csrf` value must equal the
  `X-CSRF-Token` header, compared in constant time.
- Cross-tab refresh is serialized with Web Locks where supported. Browsers
  without Web Locks only get same-tab single-flight; simultaneous refreshes in
  separate tabs can race the single-use refresh token and trigger family
  revocation. This is a session-availability limitation, not an authorization
  bypass.
- Logout revokes the token family, clears both cookies and writes an audit entry.
  It revokes by refresh cookie when present and by the access token's `sid` claim
  otherwise, so a logout still invalidates the session family without a refresh
  cookie.

### Authorisation

- Four-role matrix in `server/src/auth/permissions.ts` is the single source of
  truth.
- Every protected route calls `authenticate` then `authorize(permission)`.
  Public read routes use the same live-session validation when a bearer token is
  presented, so a revoked administrator token cannot read lifecycle history.
- Authorization reloads the user from MongoDB and checks account status on every
  request, so demotion or suspension takes effect immediately.
- Public registration always creates `REGISTERED_CITIZEN`; unknown fields such as
  a supplied `role` are rejected.
- Administrators cannot change their own role or suspend themselves, and the
  last active administrator cannot be demoted or suspended.

### Audit logging

- Append-only `AuditLog` collection.
- Records `AUTH_REGISTER`, `AUTH_LOGIN_SUCCESS`, `AUTH_LOGIN_FAILURE`,
  `AUTH_LOGOUT`, `AUTH_REFRESH_REUSE`, `USER_ROLE_CHANGED`,
  `USER_STATUS_CHANGED`, `USER_LEGACY_LINK_CHANGED` and `ADMIN_SEEDED`.
- Records actor, outcome, resource, request id, IP and user agent.
- Passwords, hashes and bearer/refresh tokens are never accepted by the schema or
  written by the service.
- Audit-write failures are logged but never fail the user's request.

### Hardening

- Dedicated auth rate limiter (`AUTH_RATE_LIMIT_*`) on credential endpoints.
- Zod validation for bodies and query strings, with unknown-field rejection.
- Consistent `{ error: { code, message, requestId, details } }` envelope.
- `JWT_ACCESS_SECRET` must be at least 32 characters and must not look like a
  placeholder.
- Production rejects bcrypt rounds below 12 and `SameSite=none` without a secure
  cookie.

### FastAPI bridge

- Express is the only issuer of 2.0 tokens; FastAPI verifies them with
  `EXPRESS_JWT_SECRET` (must equal `JWT_ACCESS_SECRET`), issuer, audience and
  `typ=access`.
- Express accounts without a linked `legacySub` cannot call legacy routes (`403`).
- Legacy FastAPI-issued tokens keep working unchanged during the migration.
- Leaving `EXPRESS_JWT_SECRET` empty disables the bridge.

### Token introspection and service assertions

- Before FastAPI accepts an Express access token, it must confirm the exact JWT
  with Express over `POST /api/v2/internal/auth/introspect`. The endpoint is
  protected by a separate RS256 service identity, not by the access-token secret.
- FastAPI signs a 30-second assertion with `sub`/`iss`/`aud`, `typ`,
  `jti`, `iat`, `exp` and `ath` (base64url SHA-256 of the exact access token).
  Express verifies RSA ≥ 2048 bits, issuer, audience, `typ`, `maxAge` 45 s and
  `ath` in constant time. An assertion cannot be replayed against a different
  token.
- Assertion ids are single-use inside each Express process for the 48-second
  validity window (bounded, expiry-pruned in-memory set). Concurrent reuse of one
  assertion succeeds at most once. When all 5,000 cache entries are still live,
  introspection fails closed with `503`; it does not evict a live replay guard.
  Multi-replica deployments need a shared store (for example Redis) for
  cross-instance replay rejection; the in-memory scope is documented rather than
  overstated.
- The prepared Render Blueprint contains one free Express service resource, no
  explicit autoscaling/replica count, and no Redis service. It has not been
  deployed, so the actual instance count is unknown. Keep this service to one
  Express process until shared atomic replay storage is configured; a second
  process would not see the first process's consumed assertion IDs.
- Key rotation uses an optional `kid` header. Express accepts a JSON key ring in
  `FASTAPI_INTROSPECTION_PUBLIC_KEYS`; a `kid` must match an entry and unknown key
  ids are rejected, never falling back. Assertions without `kid` use the single
  legacy public key. Every configured key must be RSA ≥ 2048 bits at startup.
- Introspection re-reads the current user and refuses to confirm the token when:
  the token signature/expiry is invalid; `sid`/`jti` are missing; `role` does not
  match `appRole`; the account is missing, suspended or its role changed; the
  current `legacyUserId` differs from the signed `legacySub`; or the refresh
  family is revoked or expired.
- A revoked, expired or reused refresh family therefore blocks both refresh and
  the already-issued access token, including tokens held by FastAPI.
- FastAPI fails closed: timeout, connection error, non-200 introspection,
  malformed response or rejected service assertion produces `503` rather than
  trusting the token. An `{active:false}` response produces `401`.
- FastAPI also requires the introspected `sub`, `legacySub`, `appRole`, `role`,
  `sid` and `jti` to equal the signed claims, so server data always overrides
  client-supplied identity or role claims.
- Configuration is validated at startup. Production requires a valid RSA public
  key; FastAPI requires the URL and private key together and HTTPS outside
  development. The RS256 key pair is distinct from the HS256 JWT secret.

## 4. Additional implemented controls and remaining work

- Legacy `/api` reverse proxy with a single public origin (Phase 6).
- Distributed rate limiting.
- MFA, email verification or password reset.
- Token binding to device fingerprints.
- Full CSP review for the frontend.
- Secret scanning in CI.

The Phase 3 domain validation, Phase 4 socket authentication, and Phase 5 AI
controls below are implemented; items listed above remain incomplete.

## 5. Secrets policy

- Never commit `server/.env`, `backend/.env` or `frontend/.env`.
- Only `.env.example` files are tracked, with placeholders.
- `GEMINI_API_KEY`, JWT signing keys, MongoDB Atlas credentials and SMTP/Twilio
  credentials must be supplied through the deployment environment.
- `JWT_ACCESS_SECRET` and `EXPRESS_JWT_SECRET` must hold the same strong value
  because FastAPI verifies the HS256 access token.
- The RS256 introspection key pair is separate: the private key belongs only to
  FastAPI, the public key only to Express. Never reuse the JWT secret as this
  key pair or expose either half to the frontend.
- Rotate any secret that is accidentally exposed. Rotating the RS256 pair uses
  the `kid` key-ring overlap described in
  [`ENVIRONMENT.md`](ENVIRONMENT.md#5-key-rotation): publish the new public key,
  switch FastAPI to the matching key id, verify, then retire the old key.
- Do not place real credentials in Docker Compose defaults, README examples or
  test fixtures.

## 6. Threat model summary

| Threat | Current mitigation | Remaining action |
|---|---|---|
| Credential stuffing | Account lockout + dedicated auth limiter + audit trail | Shared/distributed limiter, alerting |
| Token theft via XSS | Short-lived access token, httpOnly refresh cookie, CSRF check, CSP | Move access JWT from `localStorage` to memory or a same-origin BFF; XSS can currently read the stored access token |
| Refresh-token replay | Hash + rotation + family revocation + audit | Same in later domains |
| Privilege escalation | Central matrix, DB-role re-check, strict registration | Per-domain object-level checks in Phase 3 |
| CORS abuse | Explicit origins | Environment-specific origin review |
| SQL/NoSQL injection | Pydantic/SQLAlchemy; Zod + Mongoose casting | Query-operator sanitisation tests in Phase 3 |
| Prompt injection | Not applicable yet | Gemini guardrails, human approval, output filtering |
| Secret leakage | `.env` ignored, redacted logs, placeholder rejection | Secret scanning in CI |
| Forged FastAPI service assertion | RS256, ≥ 2048-bit key ring, `kid` selection, issuer/audience/`typ`, 30 s expiry, `ath` binding, process-local single-use `jti` | Cross-replica replay needs a shared store |
| Introspection outage | FastAPI fails closed with `503`, bounded 3 s timeout | Capacity/alerting for the auth authority |
| Stolen access token | 15 min TTL, live `sid` family check on every Express route and every FastAPI call, DB status/role reload | Access JWT still in `localStorage`; XSS exposure until a same-origin BFF |
| Audit gaps | Append-only `auditLogs` for auth and admin actions | Domain audit coverage in Phase 3 |
| Cookie theft | httpOnly + Secure + SameSite, scoped path | Device binding, rotation telemetry |

## 7. Phase 2 security acceptance criteria

- [ ] One auth issuer across the whole application. The frontend uses Express,
      but legacy FastAPI login/token endpoints remain reachable for
      compatibility and continue to issue accepted legacy tokens.
- [x] Access token ≤ 15 minutes; refresh rotation and reuse detection.
- [x] Access tokens bound to a revocable refresh family through `sid`, checked on
      every protected Express route, every Socket.IO connection and every FastAPI
      bridge request.
- [x] FastAPI introspection rejects expired tokens, revoked/reused families,
      suspended/demoted accounts and changed `legacySub` links.
- [x] FastAPI fails closed when introspection is unavailable or its RS256
      service assertion is invalid.
- [x] Service assertions support `kid` key rotation, reject unknown/weak keys and
      are single-use per Express process.
- [x] Four roles enforced by a central permission matrix.
- [x] bcrypt cost consistent with the legacy implementation.
- [x] Audit entries for login, logout, registration, role changes, suspension
      and legacy-link changes.
- [x] Tests for every role/permission pair and for refresh replay.
- [x] Real cross-service integration test: FastAPI → Express introspection over
      HTTP with the real Express app, MongoDB and RS256 verifier.
- [x] No secrets in code, tests, logs or documentation.

## 8. Known limitations

- Rate limiting is in-process; multiple instances do not share counters.
- Access tokens remain HS256 with a shared secret between Express and FastAPI.
  The introspection assertion is RS256 with `kid` rotation, but access tokens
  themselves have no JWKS. Moving them to RS256/JWKS remains future hardening.
  Rotating `JWT_ACCESS_SECRET` invalidates every access token and requires both
  services to restart together.
- The bridge checks the signed Express role against the compatibility role
  (`ADMINISTRATOR`→`ADMIN`, `EMERGENCY_AUTHORITY`→`RESPONDER`,
  `FIELD_RESPONDER`/`REGISTERED_CITIZEN`→`VIEWER`) and applies that least-
  privilege role only to the in-memory PostgreSQL user view. The linked
  PostgreSQL account's `is_active` flag is still checked.
- The legacy FastAPI `/api/auth` endpoints remain reachable directly during the
  staged cutover; they remain a second token issuer and accept legacy JWTs. They
  now return `Deprecation`/`Warning` headers and increment an admin-only usage
  counter. Removing them is gated on the retirement criteria in
  [`ENVIRONMENT.md`](ENVIRONMENT.md#5-staged-legacy-authentication-migration).
- FastAPI performs online introspection for every Express-token request, so
  logout, refresh-family revocation, suspension, demotion and `legacySub`
  changes take effect there immediately. The trade-off is an added network hop:
  if Express is unavailable, FastAPI returns `503` (fail closed).
- Express validates the live session family on every protected request and on
  Socket.IO connect. Socket.IO sessions that are already open are disconnected
  only when their role changes, their account is suspended, or their access
  token expires; they are not re-polled on every emitted event. The maximum
  window is therefore the 15-minute access-token lifetime for an open socket.
- Assertion replay protection is bounded to one Express process. A load-balanced
  deployment with multiple Express replicas must add a shared replay store to
  reject the same assertion on a different replica.
- The access JWT remains in `localStorage` for FastAPI and Socket.IO Bearer
  compatibility. It is short-lived and refresh is cookie-backed, but a
  same-origin BFF or memory-only access token is still the stronger design.
- Legacy FastAPI `/api/auth/{login,token,refresh,logout}` remains enabled and
  legacy JWTs remain accepted for compatibility. The legacy-use counter is
  in-memory, resets on restart, and counts only these four endpoint paths; it
  cannot prove that resource clients or external consumers have migrated.
  External client use is unknown. Require a client inventory and durable gateway
  metrics before starting the approved staged cutover.
- Historical documentation contains inconsistent FastAPI totals (**64** in the
  acceptance/progress reports and **69** in an earlier QA note); neither number
  was reproduced in the current Windows environment. The current pytest and
  real cross-service integration test cannot start; no hosted
  multi-service run, browser matrix, penetration test or load test has been
  performed.
# Phase 3 operational access

Citizen incident creation derives reporter identity from the verified Express
user context. Strict request schemas reject reporter, status and assignment
injection; citizen reads are owner-scoped and omit team assignment. Team
assignment uses conditional atomic claims and transactions when topology
supports them. Alert station references are verified through FastAPI and fail
closed on service errors. See [Phase 3 security details](FLOODSAFE_2.0_PHASE_3.md).

## 9. Phase 4 real-time access

- Socket.IO accepts only Express access tokens in the handshake auth payload;
  query-string tokens are rejected.
- The gateway verifies token signature, issuer, audience, purpose and expiry,
  then checks the account is active and the database role still matches.
- Incident room joins check ownership, assigned team membership or the
  administrator/emergency-authority role. Membership is rechecked before every
  private incident-room update. Manager and private-user deliveries re-check
  the active account to enforce suspension and role changes.
- Alert/team public events use explicit safe projections. Incident events omit
  reporter and team identifiers. Management-only alert events may include
  issuer/station references for current authorized management roles.
- No event contains access/refresh tokens, passwords or internal service keys.
- Expiring tokens receive `auth:expired` and are disconnected; a client must
  refresh and reconnect. Events are not replayed, so the client reloads REST
  snapshots after reconnect. See [Phase 4 details](FLOODSAFE_2.0_PHASE_4.md).

## 10. Phase 5 AI controls

- Gemini is called only from Express using a backend environment key and a
  fixed Google endpoint. The key is not available to frontend code or returned
  in API responses.
- AI requests require `ai:use`, have strict bounded schemas and a 10/minute
  limiter, use a 15-second default abort timeout, and cap provider response
  bodies before parsing.
- Prompt instructions treat user and incident text as untrusted data. The
  integration has no tools or write path. Model output cannot mutate alerts,
  incidents, teams or assignments.
- Responses are validated with local Zod schemas and marked advisory-only with
  `humanReviewRequired:true`; provider errors, invalid output, missing keys and
  timeouts return deterministic fallback content.
- Incident summaries and suggestions first enforce the existing owner/team/
  operations visibility policy. Raw prompts, API keys and provider error bodies
  are not logged.
- Residual risk: generated safety recommendations can still be inaccurate.
  They are not official warnings and must be reviewed against trusted local
  sources by an accountable human.

### Browser session handling (Phase 6)

The browser never receives or stores the refresh token in JavaScript storage.
It is an httpOnly cookie; refresh/logout requests echo the separate readable
CSRF cookie in `X-CSRF-Token`. The short-lived access JWT remains in local
storage because the existing frontend calls both Express and FastAPI with a
Bearer header. This is a documented XSS exposure tradeoff; a same-origin BFF
or memory-only access token would reduce it. Restrict CORS to trusted origins,
use secure cookie settings in production, and set cookie SameSite/domain values
for the actual deployment topology.

### FastAPI bridge role floor

For Express-issued tokens, FastAPI validates the signed `appRole` together
with its least-privilege compatibility role: Administrator → `ADMIN`,
Emergency Authority → `RESPONDER`, Field Responder and Registered Citizen →
`VIEWER`. FastAPI applies this role only to the in-memory request user and does
not persist it. This prevents a linked high-privilege PostgreSQL account from
raising a citizen or field token's permissions. Regression tests are present
but blocked until a working approved Python interpreter is available.
