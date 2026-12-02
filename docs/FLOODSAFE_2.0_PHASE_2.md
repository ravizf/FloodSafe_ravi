# FloodSafe 2.0 — Phase 2: Authentication, RBAC, Audit and the FastAPI Bridge

- **Status:** Implemented, pending review
- **Branch:** `feature/floodsafe-2.0`
- **Scope:** Express authentication authority, four-role RBAC, audit logging,
  FastAPI token bridge
- **Not in scope:** domain CRUD, realtime events, Gemini, legacy proxy, frontend
  cutover

Phase 2 keeps the strangler-style coexistence agreed in Phase 0/1. The legacy
FastAPI + PostgreSQL + React stack remains available, and the frontend now uses
Express authentication. However, legacy FastAPI login/token routes remain
reachable for compatibility, so Express is not yet the single issuer across
the whole application; see the final acceptance report.

## 1. What was built

### 1.1 Models (`server/src/models/`)

| Model | Purpose |
|---|---|
| `User` | normalized unique email, bcrypt hash (excluded from queries by default), four-role assignment, `ACTIVE`/`SUSPENDED` status, optional `legacyUserId`, `lastLoginAt`, `failedLoginAttempts`, `lockoutUntil` |
| `RefreshToken` | SHA-256 token hash, family id, expiry, revocation, replacement link, last use, IP and user agent |
| `AuditLog` | append-only auth/admin audit trail with actor, outcome, resource, request id, IP, user agent and non-sensitive metadata |

Indexes:

- `users.email` unique.
- `users.legacyUserId` unique **partial** on string values (so the many unlinked
  `null`s do not collide).
- `refreshTokens.tokenHash` unique; `familyId`; `userId + revokedAt`;
  `expiresAt`.
- `auditLogs.createdAt`; `actorId + createdAt`; `action + createdAt`.

### 1.2 Authentication (`server/src/auth/`, `server/src/services/`)

- bcrypt hashing with configurable cost (12 by default; production enforces
  ≥ 12).
- Timing-equalised login: unknown emails still run a bcrypt comparison.
- Account lockout after `AUTH_MAX_FAILED_ATTEMPTS` for
  `AUTH_LOCKOUT_MINUTES`, with `Retry-After`.
- HS256 access tokens (15 minutes) carrying `sub`, `legacySub`, `appRole`,
  `role`, `permissions`, `typ`, `iss`, `aud`, `jti`, `iat`, `exp`.
- Opaque refresh tokens (48 random bytes) stored only as SHA-256 hashes.
- Refresh-token families with rotation and reuse detection: replay revokes the
  whole family and writes an audit entry.
- httpOnly `fs_refresh` cookie scoped to `/api/v2/auth`, plus readable `fs_csrf`
  cookie and `X-CSRF-Token` header (double-submit, constant-time comparison).
- Logout revokes the family, clears both cookies and audits the event.

### 1.3 Authorization (`server/src/auth/permissions.ts`)

| Permission | ADMINISTRATOR | EMERGENCY_AUTHORITY | FIELD_RESPONDER | REGISTERED_CITIZEN |
|---|:---:|:---:|:---:|:---:|
| `user:manage` | yes | no | no | no |
| `alert:manage` | yes | yes | no | no |
| `incident:manage` | yes | yes | yes | no |
| `team:manage` | yes | yes | no | no |
| `advisory:manage` | yes | yes | no | no |
| `public:read` | yes | yes | yes | yes |
| `ai:use` | yes | yes | yes | yes |
| `audit:read` | yes | yes | no | no |

`authenticate` verifies the bearer token and reloads the user from MongoDB.
`authorize(permission)` checks the **current database role**, so role changes
and suspensions take effect immediately on Express APIs even while an access
token is still valid. FastAPI bridged requests additionally confirm the exact
token with Express introspection, so account status, role, `legacySub` and
refresh-family revocation are checked live there too.

Public registration always creates `REGISTERED_CITIZEN`; unknown fields
(including a supplied `role`) are rejected by the strict Zod schema.

### 1.4 API surface

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v2/auth/register` | public | Create a citizen and start a session |
| `POST` | `/api/v2/auth/login` | public | Sign in |
| `POST` | `/api/v2/auth/refresh` | cookie + CSRF | Rotate refresh token, issue access token |
| `POST` | `/api/v2/auth/logout` | cookie + CSRF | Revoke family, clear cookies |
| `GET` | `/api/v2/auth/me` | bearer | Current user and permissions |
| `POST` | `/api/v2/internal/auth/introspect` | RS256 service assertion | Internal token/session introspection for FastAPI |
| `GET` | `/api/v2/admin/users` | `user:manage` | Paginated user list |
| `PATCH` | `/api/v2/admin/users/:id/role` | `user:manage` | Change role |
| `PATCH` | `/api/v2/admin/users/:id/status` | `user:manage` | Activate/suspend |
| `PATCH` | `/api/v2/admin/users/:id/legacy-link` | `user:manage` | Link legacy PostgreSQL id |
| `GET` | `/api/v2/admin/audit-logs` | `audit:read` | Paginated audit trail |

Administrative safety rules:

- An administrator cannot change their own role or suspend themselves
  (`409 SELF_MODIFICATION_FORBIDDEN`).
- The last active administrator cannot be demoted or suspended
  (`409 LAST_ADMIN_PROTECTED`).
- Changing a role, suspending an account or changing the legacy link revokes the
  target's refresh families.

### 1.5 Audit events

`AUTH_REGISTER`, `AUTH_LOGIN_SUCCESS`, `AUTH_LOGIN_FAILURE`, `AUTH_LOGOUT`,
`AUTH_REFRESH_REUSE`, `USER_ROLE_CHANGED`, `USER_STATUS_CHANGED`,
`USER_LEGACY_LINK_CHANGED`, `ADMIN_SEEDED`.

Passwords, hashes and bearer/refresh tokens are never accepted by the schema and
never written by the service. Audit-write failures are logged and do not fail the
user's request.

### 1.6 FastAPI bridge (`backend/app/core/`)

- `decode_express_access_token` verifies HS256, `iss`, `aud` and `typ=access`
  using `EXPRESS_JWT_SECRET`.
- `get_current_user` tries the legacy verifier first, then the Express verifier.
- The Express `sub` is a MongoDB id; FastAPI resolves the PostgreSQL user from
  `legacySub`.
- Tokens without a linked legacy account receive `403`.
- FastAPI validates the `appRole`/compatibility-role pair and applies the
  mapped least-privilege role to the in-memory PostgreSQL user object. It checks
  that linked PostgreSQL account is active but does not consult Express session
  revocation or current Express account state.
- Leaving `EXPRESS_JWT_SECRET` empty disables the bridge; legacy FastAPI tokens
  keep working either way. Legacy FastAPI auth routes remain reachable and can
  still issue those tokens.

Role mapping for the legacy `role` claim:

| 2.0 role | Legacy role |
|---|---|
| `ADMINISTRATOR` | `ADMIN` |
| `EMERGENCY_AUTHORITY` | `RESPONDER` |
| `FIELD_RESPONDER` | `VIEWER` |
| `REGISTERED_CITIZEN` | `VIEWER` |

For Express-issued FastAPI bridge requests, FastAPI derives a least-privilege
legacy role from the signed `appRole`, validates the pair, and does not persist
that request role into PostgreSQL. Field responders and citizens cannot inherit
admin access through a linked legacy account. The bridge hardening tests now
pass: 20 mocked cases and 9 real cross-service integration cases.

### 1.7 Operations

- `npm run seed:admin` creates or promotes a bootstrap administrator without
  changing an existing password.
- `GET /api/v2/system/info` reports `phase: phase-2-auth-rbac`, the four roles,
  token lifetimes and the cookie/CSRF policy.
- `SERVICE_VERSION` is `2.0.0-phase2`.

## 2. Files

### Created

- `server/src/auth/{permissions,password,tokens,cookies,context,introspection}.ts`
- `server/src/auth/README.md`
- `server/src/config/service.ts`
- `server/src/models/{User,RefreshToken,AuditLog,index}.ts`
- `server/src/models/README.md`
- `server/src/schemas/{auth,admin}.schema.ts`
- `server/src/services/{auth,session,user,audit}.service.ts`
- `server/src/middleware/{authenticate,authorize,validate,auth-rate-limit}.ts`
- `server/src/controllers/{auth,admin}.controller.ts`
- `server/src/routes/{auth,admin}.routes.ts`
- `server/src/scripts/seed-admin.ts`
- `server/tests/{auth,session,rbac,bridge}.test.ts`
- `server/tests/helpers/{test-db,auth}.ts`
- `backend/tests/test_express_bridge.py`
- `docs/FLOODSAFE_2.0_PHASE_2.md`

### Modified

- `server/src/config/env.ts` — auth, cookie, bcrypt, lockout and rate-limit
  configuration with production guards.
- `server/src/app.ts` — cookie parsing, auth/admin routers, Phase 2 root
  description.
- `server/src/routes/index.ts`, `server/src/services/health.service.ts`,
  `server/src/controllers/system.controller.ts` — Phase 2 phase and capability
  reporting.
- `server/src/middleware/error-handler.ts` — `Retry-After`/`WWW-Authenticate`
  headers from typed errors.
- `server/src/utils/errors.ts` — auth error classes.
- `server/src/types/express.d.ts` — request auth context.
- `server/tests/{setup,env,health,system}.test.ts` — Phase 2 expectations.
- `server/.env.example`, `.env.example`, `server/package.json` — new variables
  and `seed:admin`.
- `backend/app/core/{config,security,dependencies}.py` — bridge verification and
  `legacySub` resolution.
- Documentation: `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`,
  `docs/TESTING.md`, `docs/SETUP.md`, `docs/ER_DIAGRAM.md`,
  `docs/CAPSTONE_SYLLABUS_MAPPING.md`, `docs/ADR/0002-express-auth-authority.md`,
  `server/README.md`, root `README.md`.

## 3. Test results

| Suite | Command | Result |
|---|---|---|
| Backend | `pytest -q` | **46 passed** |
| Frontend | `npm test` | **16 passed** |
| Frontend build | `npm run build` | succeeded |
| Server typecheck | `npm run typecheck` | clean |
| Server tests | `npm test` | **65 passed** |
| Server build | `npm run build` | succeeded |
| Server audit | `npm audit` | 0 vulnerabilities |

The recorded Phase 2 server tests cover registration, duplicate email, role-injection
rejection, hashing, login, generic failures, timing-equalised unknown users,
lockout, suspension, access-token expiry, rotation, reuse detection, CSRF,
logout/revocation, all four roles, the permission matrix, admin actions, audit
creation and filtering, and the bridge claims. The full backend suite now passes
**64 tests**, including 20 bridge cases and 9 real Express → FastAPI
introspection cases. Phase 7's role-capping and privilege-escalation cases are
part of that passing run.

## 4. Security considerations

- The React frontend uses Express as its issuer. Direct legacy FastAPI login is
  retained for backwards compatibility during the staged cutover; it remains a
  second issuer until the legacy routes are retired.
- Access tokens live 15 minutes; refresh tokens rotate and are hashed at rest.
- Refresh cookies are httpOnly, path-scoped and `SameSite=strict` by default,
  `Secure` in production.
- CSRF is enforced on cookie-authenticated endpoints.
- Express authorization uses its current database role. FastAPI checks Express
  `appRole`/legacy-role claims and caps bridged field responders/citizens to
  `VIEWER` without persisting the role override.
- Registration cannot escalate privileges.
- Errors are generic and never leak internal details.
- Secrets are environment-only; placeholder or short JWT secrets are rejected.
- Audit logs exclude secrets.

Known limitations:

- Rate limiting is in-process.
- Access tokens remain HS256 with a shared secret; the FastAPI service assertion
  itself uses RS256 with a separate key pair. Full RS256/JWKS for access tokens
  and multi-key assertion rotation remain future hardening.
- The legacy `/api/auth` issuer remains enabled; the staged cutover is not
  complete even though FastAPI compatibility tests now pass.
- MFA, email verification and password reset are not implemented.

## 5. Next phase

Phase 3 adds the Mongoose domain models and CRUD for flood alerts, emergency
incidents, response teams and notifications, all authorized through the Phase 2
matrix and recorded in the audit trail.
