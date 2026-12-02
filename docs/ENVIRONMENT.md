# FloodSafe 2.0 environment reference

Updated: 2026-12-02

This page is the authoritative reference for environment variables used by the
three runtimes:

| Runtime | Working directory | Template |
|---|---|---|
| Express 2.0 API (auth authority) | `server/` | `server/.env.example` |
| FastAPI legacy/ML/spatial API | `backend/` | `.env.example` (repository root) |
| React frontend | `frontend/` | `frontend/.env.example` |

Never commit a populated `.env` file. Only the `.example` templates are tracked.
The root template includes known demo-only local seed passwords as well as
placeholders; replace every seed/default value before using it with a database
that is reachable by anyone else. Local `.env` files are git-ignored.

## 1. Express authentication authority (`server/.env`)

### Core

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `production` enables the strictest checks |
| `PORT` / `HOST` | `4000` / `0.0.0.0` | |
| `API_PREFIX` | `/api/v2` | Must start with `/` |
| `MONGODB_URI` | local MongoDB | Must start with `mongodb://` or `mongodb+srv://` |
| `CORS_ORIGINS` | local origins | Comma-separated origins, no wildcard, no paths |
| `RATE_LIMIT_ENABLED` | `true` | Set to `false` only in tests |

### Access tokens and sessions

| Variable | Default | Validation |
|---|---|---|
| `JWT_ACCESS_SECRET` | none (required) | ≥ 32 chars; placeholder markers rejected |
| `JWT_ISSUER` | `floodsafe-express` | Must match the FastAPI bridge |
| `JWT_AUDIENCE` | `floodsafe-api` | Must match the FastAPI bridge |
| `ACCESS_TOKEN_TTL_MINUTES` | `15` | 1–60 |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | 1–30 |
| `BCRYPT_ROUNDS` | `12` | 4–15; production requires ≥ 12 |
| `AUTH_MAX_FAILED_ATTEMPTS` | `5` | 1–20 |
| `AUTH_LOCKOUT_MINUTES` | `15` | 1–1440 |
| `AUTH_RATE_LIMIT_WINDOW_MS` | `900000` | 60 s–1 h |
| `AUTH_RATE_LIMIT_MAX` | `20` | 1–1000 |
| `COOKIE_SECURE` | `auto` | `auto` = secure in production |
| `COOKIE_SAME_SITE` | `strict` | `none` requires a secure cookie |
| `COOKIE_DOMAIN` | empty | Optional parent-domain cookie scope |

Access tokens are HS256 JWTs signed with `JWT_ACCESS_SECRET` and carry `sub`,
`legacySub` (when linked), `appRole`, `role`, `permissions`, `sid`, `jti`, `typ`,
`iss`, `aud`, `iat` and `exp`. `sid` is the refresh-token family id, so a session
revocation can be checked without the access token being re-issued.

### FastAPI service-assertion verification

| Variable | Default | Validation |
|---|---|---|
| `FASTAPI_INTROSPECTION_PUBLIC_KEY` | empty | Compatibility key for unkeyed assertions; RSA ≥ 2048 bits, PEM |
| `FASTAPI_INTROSPECTION_PUBLIC_KEYS` | empty | Production key ring JSON object keyed by assertion `kid`; overlapping keys supported |
| `FASTAPI_INTROSPECTION_ISSUER` | `floodsafe-fastapi` | Must equal FastAPI's private-key issuer |
| `FASTAPI_INTROSPECTION_AUDIENCE` | `floodsafe-express-introspection` | Must equal FastAPI's audience |

The public key is used only to verify short-lived RS256 assertions presented to
`POST /api/v2/internal/auth/introspect`. It is deliberately a different key type
and value from `JWT_ACCESS_SECRET`.

### Bootstrap and AI

| Variable | Notes |
|---|---|
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | Used only by `npm run seed:admin` |
| `GEMINI_API_KEY` | Server-only; leaving it blank uses deterministic fallbacks |
| `GEMINI_MODEL` / `GEMINI_REQUEST_TIMEOUT_MS` | Provider model and request bound |
| `SERVICE_VERSION` | Reported by `/api/v2/system/info` |

## 2. FastAPI (`backend/.env`)

### Legacy platform

The existing FastAPI settings remain unchanged: `DATABASE_URL`, `SECRET_KEY`,
`ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, CORS origins,
notification providers, ML flags and rate limits. See the repository
`.env.example` for the complete list.

`SECRET_KEY` must be at least 32 characters outside development; placeholder
markers are rejected.

### Express bridge

| Variable | Default | Notes |
|---|---|---|
| `EXPRESS_JWT_SECRET` | empty | Must equal Express `JWT_ACCESS_SECRET`; empty disables the bridge |
| `EXPRESS_JWT_ISSUER` | `floodsafe-express` | Must equal Express `JWT_ISSUER` |
| `EXPRESS_JWT_AUDIENCE` | `floodsafe-api` | Must equal Express `JWT_AUDIENCE` |
| `EXPRESS_AUTH_INTROSPECTION_URL` | empty | HTTP(S) URL without embedded credentials; HTTPS outside development |
| `EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY` | empty | RSA PEM private key; configure together with the URL |
| `EXPRESS_AUTH_INTROSPECTION_ISSUER` | `floodsafe-fastapi` | Must equal Express's expected issuer |
| `EXPRESS_AUTH_INTROSPECTION_AUDIENCE` | `floodsafe-express-introspection` | Must equal Express's expected audience |
| `EXPRESS_AUTH_INTROSPECTION_TIMEOUT_SECONDS` | `3.0` | 0.25–10 s |

Outside development, the bridge settings are validated as a group:

- URL and private key must both be present or both be absent.
- The URL must be HTTPS and must not embed credentials.
- The private key must sign a valid RS256 assertion.
- If `EXPRESS_JWT_SECRET` is set, the introspection URL and key are required.

## 3. Key separation

Two independent signing systems are used:

| Purpose | Algorithm | Private material | Where the public half lives |
|---|---|---|---|
| Express access tokens | HS256 | `JWT_ACCESS_SECRET` (symmetric) | Express only; the same value is shared with FastAPI as `EXPRESS_JWT_SECRET` for signature verification |
| FastAPI → Express service assertion | RS256 | `EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY` (FastAPI only) | `FASTAPI_INTROSPECTION_PUBLIC_KEY` (Express only) |

Rules:

- The RS256 private key never appears in the frontend, the Express service, the
  repository or any `VITE_*` variable.
- `JWT_ACCESS_SECRET` and the RSA key pair are independent. Compromise of the
  shared HS256 secret does not allow forging a FastAPI service assertion.
- The public key may be configured through the environment in PEM form with
  literal `\n` escapes; both runtimes normalise `\n` before use.
- Test keys are generated at runtime in `server/tests/setup.ts` and
  `backend/tests/test_express_bridge.py`; no test private key is committed.
- The frontend holds only the short-lived access JWT returned by Express. It
  never receives a refresh token, service assertion or signing key.

## 4. Generating and rotating keys

Generate a JWT secret:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Generate an RS256 service-assertion key pair:

```powershell
node -e "const {generateKeyPairSync}=require('node:crypto');const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});console.log(privateKey.export({type:'pkcs8',format:'pem'}));console.log(publicKey.export({type:'spki',format:'pem'}))"
```

Set the private key in `backend/.env` and the public key in `server/.env` using
PEM content (with literal `\n` escapes if the value is on one line):

```dotenv
# backend/.env
EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY="<PEM-encoded RSA private key>"

# server/.env
FASTAPI_INTROSPECTION_PUBLIC_KEY="<PEM-encoded RSA public key>"
```

Rotation supports overlapping `kid` values through
`FASTAPI_INTROSPECTION_PUBLIC_KEYS` (JSON object from key id to PEM public key).
FastAPI signs assertions with `EXPRESS_AUTH_INTROSPECTION_KEY_ID`, and Express
accepts only configured key IDs. Keep the previous public key configured while
FastAPI instances are being rotated:

1. Generate a new RSA pair and assign a new, unique key ID.
2. Add the new public key to the Express key ring while retaining the old key.
3. Configure and roll out FastAPI with the matching new private key and key ID.
4. Confirm all FastAPI instances use the new ID, then remove the old public key
   after the maximum assertion lifetime plus clock tolerance.
5. For emergency compromise, remove the affected public key immediately and
   rotate the FastAPI private key; requests from instances still using the
   removed key fail closed until they are updated.

The single `FASTAPI_INTROSPECTION_PUBLIC_KEY` remains a compatibility option
only for assertions without `kid`. Prefer the key ring and explicit key IDs for
production rotation. Keep RSA private material exclusively in FastAPI and
public verification material in Express.

Rotating `JWT_ACCESS_SECRET` invalidates every access token. Rotate it together
with FastAPI's `EXPRESS_JWT_SECRET` and expect refresh sessions to continue until
their next access-token issue; revoke families explicitly if immediate sign-out
is required.

## 5. Staged legacy-authentication migration

Express is the frontend's authentication authority, but the migration is
intentionally staged:

1. **Express issuance + legacy acceptance (current).** Frontend login/register
   use Express. FastAPI accepts Express tokens after signature verification,
   `legacySub` resolution and online introspection, and still accepts its own
   legacy tokens. FastAPI `/api/auth` login/refresh remains reachable.
2. **Stop legacy issuance (not done).** After clients are migrated, block legacy
   FastAPI login/token/refresh at the FastAPI route boundary and at public
   ingress. The Render Blueprint exposes FastAPI as its own web service, so a
   proxy-only block is insufficient while clients can reach the FastAPI origin
   directly. Keep validating already-issued legacy access tokens through their
   maximum lifetime and preserve a tested rollback window.
3. **Legacy-token retirement (not done).** After old sessions expire, owners
   confirm no remaining consumers, and a separate approval, remove legacy JWT
   acceptance and obsolete auth routes/settings. Preserve PostgreSQL user
   administration if the domain still owns those accounts.

Until step 3, a legacy FastAPI token is a second authentication path. This is a
known release risk and is tracked in `SECURITY.md` and
`FINAL_ACCEPTANCE_REPORT.md`.

## 6. Test and CI settings

The automated suites set their own values and do not read `.env`:

- `server/tests/setup.ts`: test JWT secret, bcrypt rounds 4, rate limiting off,
  and a runtime-generated RS256 introspection key pair.
- `backend/tests/test_express_bridge.py`: per-module runtime RSA keys and a
  mocked introspection transport.
- `backend/tests/test_express_integration.py`: starts the real Express app with
  `mongodb-memory-server` and the real RS256 verifier, then drives FastAPI over
  HTTP.

No production secret is required to run the tests.

## 7. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Startup: `FASTAPI_INTROSPECTION_PUBLIC_KEY is required in production` | The public key is missing from `server/.env` |
| Startup: `must be a valid RSA public key of at least 2048 bits` | Wrong key type, truncated PEM or < 2048 bits |
| Introspection returns `503` | Express is unreachable, the URL/key pair is incomplete, or the service assertion was rejected |
| Introspection returns `401` then `{active:false}` | The user token is expired, the session family was revoked, the account is suspended/demoted, or `legacySub` changed |
| FastAPI returns `403` for a valid Express token | The Express account has no linked `legacySub`, or the linked PostgreSQL user does not exist |
| Every bridge call fails after a key rotation | FastAPI and Express are not using the paired halves of the same key |
