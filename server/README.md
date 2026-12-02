# FloodSafe 2.0 API Gateway (Phase 2)

This directory contains the FloodSafe 2.0 Node.js service. It is additive: the
existing FastAPI API and the ten-page React frontend continue to run unchanged.

This service implements the FloodSafe 2.0 authentication and role authority
used by the current frontend, with four-role RBAC, audit logging and a FastAPI
token bridge. Legacy FastAPI login/token endpoints remain reachable for
compatibility, so a single issuer across the complete deployment has not yet
been achieved. See the repository's final acceptance report for the bridge's
revocation and verification limits.

## What Phase 2 implements

- Everything from the Phase 1 foundation (Express 5, TypeScript, Zod
  configuration, Mongoose connection, health/liveness/readiness, structured
  logging, Helmet, CORS, compression, rate limiting, error envelopes, graceful
  shutdown).
- Mongoose `User`, `RefreshToken` and `AuditLog` models.
- bcrypt password hashing (cost 12 in production) with timing-equalised login.
- HS256 access tokens (15 minutes) and opaque, rotating refresh tokens
  (7 days) stored as SHA-256 hashes in MongoDB.
- Refresh-token families, rotation and reuse detection with family revocation.
- httpOnly refresh cookie (`fs_refresh`) plus double-submit CSRF (`fs_csrf`
  cookie + `X-CSRF-Token` header).
- Central four-role permission matrix enforced server-side.
- Account lockout after repeated failures and a stricter auth rate limiter.
- Append-only audit log for authentication and administrative actions.
- FastAPI token bridge: Express tokens carrying a linked `legacySub` are
  accepted by the legacy API.
- An administrator bootstrap script (`npm run seed:admin`).

## What is still not implemented

- Mongoose domain models and CRUD for alerts, incidents, teams and
  notifications (Phase 3).
- Socket.IO and EventEmitter (Phase 4).
- Gemini and AI guardrails (Phase 5).
- The legacy `/api` reverse proxy and frontend cutover (Phase 6).
- MFA, email verification or password reset.
- Distributed rate limiting (the limiter is in-process).

`GET /api/v2/system/info` reports these capabilities honestly.

## Requirements

- Node.js **20.19+** (verified on Node 24.14.0)
- npm **10+** (verified on npm 11.9.0)
- MongoDB **7/8/9** locally, or a MongoDB Atlas connection string
- Existing FloodSafe 1.x services are optional for authentication testing;
  they are required only when exercising the legacy bridge end to end.

## Local setup

```powershell
cd C:\me\code\floodsafe3\server

# First time only
Copy-Item .env.example .env
npm install

# Generate a strong signing secret and paste it into JWT_ACCESS_SECRET
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"

# Start the local MongoDB Windows service (PowerShell as Administrator)
Start-Service MongoDB

# Development server with watch mode
npm run dev
```

The API listens on <http://localhost:4000> by default.

### Bootstrap an administrator

```powershell
$env:ADMIN_EMAIL='admin@floodsafe.local'
$env:ADMIN_PASSWORD='<a strong password with a letter and a number>'
npm run seed:admin
```

The script creates the account if it is missing, or promotes an existing account
to `ADMINISTRATOR` **without changing its password**. It never prints or stores
the plaintext password.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start with `tsx watch` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm run typecheck` | Type-check source and tests |
| `npm test` | Run the Vitest suite |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with V8 coverage |
| `npm run seed:admin` | Create or promote the bootstrap administrator |

## Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/` | public | Service description and links |
| `GET` | `/api/v2/health` | public | API + MongoDB summary; `200` with `degraded` if MongoDB is down |
| `GET` | `/api/v2/health/live` | public | Liveness; always `200` while the process is alive |
| `GET` | `/api/v2/health/ready` | public | Readiness; `200` when MongoDB is up, `503` otherwise |
| `GET` | `/api/v2/system/info` | public | Phase, capability, role and auth-policy report |
| `POST` | `/api/v2/auth/register` | public | Create a `REGISTERED_CITIZEN` account and session |
| `POST` | `/api/v2/auth/login` | public | Sign in and receive a session |
| `POST` | `/api/v2/auth/refresh` | refresh cookie + CSRF | Rotate the refresh token and issue a new access token |
| `POST` | `/api/v2/auth/logout` | refresh cookie + CSRF | Revoke the session family and clear cookies |
| `GET` | `/api/v2/auth/me` | bearer | Current user and effective permissions |
| `GET` | `/api/v2/admin/users` | `user:manage` | Paginated user list |
| `PATCH` | `/api/v2/admin/users/:id/role` | `user:manage` | Change a user's role |
| `PATCH` | `/api/v2/admin/users/:id/status` | `user:manage` | Activate or suspend an account |
| `PATCH` | `/api/v2/admin/users/:id/legacy-link` | `user:manage` | Link or unlink a legacy PostgreSQL user id |
| `GET` | `/api/v2/admin/audit-logs` | `audit:read` | Paginated, filterable audit trail |

### Session contract

`register` and `login` return:

```json
{
  "user": {
    "id": "66f1...",
    "name": "Aarav Citizen",
    "email": "aarav@example.com",
    "role": "REGISTERED_CITIZEN",
    "status": "ACTIVE",
    "legacyUserId": null,
    "lastLoginAt": "2026-11-29T09:15:00.000Z",
    "createdAt": "2026-11-29T09:15:00.000Z",
    "updatedAt": "2026-11-29T09:15:00.000Z",
    "permissions": ["public:read", "ai:use"]
  },
  "accessToken": "<jwt>",
  "csrfToken": "<random>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "refreshExpiresIn": 604800
}
```

The refresh token is **never** returned in the JSON body. It is set as an
httpOnly cookie scoped to `/api/v2/auth`. The readable `fs_csrf` cookie must be
echoed in the `X-CSRF-Token` header on `refresh` and `logout`.

### Error envelope

All errors use:

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found: GET /api/v2/missing",
    "requestId": "4d3f...",
    "details": {}
  }
}
```

`details` is included only when the error carries structured context. Unknown
server errors never expose stack traces or database messages. Authentication
failures are deliberately generic (`Invalid email or password.`).

## Roles and permissions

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

The matrix lives in `src/auth/permissions.ts` and is the single source of truth.
Authorization reloads the user from MongoDB on every request, so role changes
and suspensions take effect immediately, even though access tokens are valid for
15 minutes.

## Environment variables

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `PORT` | `4000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `API_PREFIX` | `/api/v2` | Versioned API prefix |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/floodsafe_v2` | Local or Atlas URI |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | `5000` | Fail-fast connection timeout |
| `CORS_ORIGINS` | local Vite origins | Comma-separated; wildcards rejected |
| `LOG_LEVEL` | `info` | Pino level |
| `TRUST_PROXY` | `false` | `true`, `false`, or hop count |
| `RATE_LIMIT_ENABLED` | `true` | Baseline request limiting |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Window length |
| `RATE_LIMIT_MAX` | `300` | Requests per window |
| `JWT_ACCESS_SECRET` | none | **Required.** Min 32 chars; placeholders rejected |
| `JWT_ISSUER` | `floodsafe-express` | Validated by FastAPI's bridge |
| `JWT_AUDIENCE` | `floodsafe-api` | Validated by FastAPI's bridge |
| `ACCESS_TOKEN_TTL_MINUTES` | `15` | Range 1–60 |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | Range 1–30 |
| `BCRYPT_ROUNDS` | `12` | Must be ≥ 12 in production |
| `AUTH_MAX_FAILED_ATTEMPTS` | `5` | Lockout threshold |
| `AUTH_LOCKOUT_MINUTES` | `15` | Lockout duration |
| `AUTH_RATE_LIMIT_WINDOW_MS` | `900000` | Auth limiter window |
| `AUTH_RATE_LIMIT_MAX` | `20` | Auth requests per window |
| `COOKIE_SECURE` | `auto` | `auto` = secure only in production |
| `COOKIE_SAME_SITE` | `strict` | `strict`, `lax` or `none` (requires secure) |
| `COOKIE_DOMAIN` | empty | Optional cookie domain |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | empty | Used only by `seed:admin` |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Forced shutdown deadline |
| `SERVICE_NAME` | `floodsafe-api-v2` | Reported in health/system responses |
| `SERVICE_VERSION` | `2.0.0-phase2` | Reported in health/system responses |

Never commit `server/.env`. Only `.env.example` is tracked.

## FastAPI bridge

The access token carries:

- `sub` — MongoDB user id
- `legacySub` — PostgreSQL user id when the account is linked
- `appRole` — one of the four 2.0 roles
- `role` — legacy role (`ADMIN`/`RESPONDER`/`VIEWER`) for FastAPI compatibility
- `permissions` — effective permission list
- `typ`, `iss`, `aud`, `jti`, `iat`, `exp`

FastAPI verifies the token with `EXPRESS_JWT_SECRET` (which must equal
`JWT_ACCESS_SECRET`) and loads the PostgreSQL user named by `legacySub`. A token
without a linked legacy account is rejected with `403`. Legacy FastAPI-issued
tokens keep working unchanged, so the two systems coexist during the migration.

## Folder structure

```text
server/
+-- src/
|   +-- app.ts                 # Express application factory
|   +-- server.ts              # Process entry point, Mongo connect, shutdown
|   +-- auth/                  # Permission matrix, tokens, cookies, password
|   +-- config/
|   |   +-- env.ts             # Zod environment validation
|   |   +-- database.ts        # Mongoose connection and status
|   |   +-- service.ts         # Current service phase label
|   +-- controllers/           # HTTP request/response translation
|   +-- middleware/            # Auth, RBAC, validation, CORS, errors, logging
|   +-- models/                # User, RefreshToken, AuditLog
|   +-- routes/                # Versioned route composition
|   +-- schemas/               # Zod request schemas
|   +-- scripts/               # seed-admin
|   +-- services/              # Auth, session, user and audit services
|   +-- realtime/              # Phase 4 Socket.IO/EventEmitter (placeholder)
|   +-- ai/                    # Phase 5 Gemini integration (placeholder)
|   +-- types/                 # Express type augmentation
|   +-- utils/                 # Logger, errors, async wrapper
+-- tests/                     # Vitest + Supertest tests
+-- .env.example
+-- package.json
+-- tsconfig.json
+-- tsconfig.test.json
+-- vitest.config.mts
```

## Testing

```powershell
cd C:\me\code\floodsafe3\server
npm run typecheck
npm test
npm run build
```

The suite uses `mongodb-memory-server`. `tests/setup.ts` reuses an installed
`mongod` binary when one is found (Windows MongoDB 9.0/8.0/7.0,
`/usr/bin/mongod` or `/usr/local/bin/mongod`). If no binary is found, the
package downloads one into the local cache on first run.

Phase 2 suites:

| File | Covers |
|---|---|
| `tests/env.test.ts` | environment validation including JWT secret, cookie and bcrypt rules |
| `tests/auth.test.ts` | registration, duplicate email, hashing, login, lockout, suspension, `/me` |
| `tests/session.test.ts` | refresh rotation, reuse detection, CSRF, logout, token expiry |
| `tests/rbac.test.ts` | permission matrix, role enforcement, admin actions, audit log |
| `tests/bridge.test.ts` | Express token claims for the FastAPI bridge |
| `tests/health.test.ts`, `tests/system.test.ts`, `tests/error-handler.test.ts`, `tests/mongo.test.ts` | Phase 1 foundation |

## Security notes

- No secrets are committed; `server/.env` is ignored.
- CORS origins are explicit; wildcard origins are rejected.
- Security headers are provided by Helmet.
- Request bodies are limited to 1 MB.
- Refresh tokens are stored only as SHA-256 hashes.
- Refresh cookies are `httpOnly` and `SameSite` (default `strict`), and secure
  in production.
- CSRF uses a double-submit cookie checked in constant time.
- Passwords, hashes and tokens are never written to audit logs or responses.
- The rate limiter is in-process and is not a distributed limiter.

## Next phases

- **Phase 3:** Mongoose domain models and CRUD for alerts, incidents, teams,
  notifications and AI conversations.
- **Phase 4:** EventEmitter + Socket.IO realtime gateway with handshake auth.
- **Phase 5:** Gemini AI with mock mode and human approval.
- **Phase 6:** frontend integration and legacy cutover.
- **Phase 7:** full documentation, CI and deployment.
