# FloodSafe Deployment Notes

## Current validation note (2026-12-02)

`render.yaml` parsed locally as three services and one PostgreSQL database;
the Express service has `autoDeploy: false`. This validates YAML structure
only. The Blueprint was not applied, Atlas/PostgreSQL connectivity was not
tested, actual service instance count is unknown, and no hosted cookie, CSRF,
CORS, CSP, health, realtime or rollback check has been performed. FastAPI test
execution remains blocked by the local Python runtime; release acceptance is
not granted.

This document separates existing deployment configuration from the prepared
FloodSafe 2.0 topology. No hosted 2.0 deployment has been executed.

## 1. Existing FloodSafe 1.x

- `render.yaml` defines:
  - `floodsafe-api` — FastAPI web service
  - `floodsafe-web` — React/Vite static site
  - `floodsafe-db` — Render managed PostgreSQL 16
- The Blueprint is committed but **has not been executed** from this machine.
- Render managed PostgreSQL does not include PostGIS; the API reports the
  GeoJSON fallback.
- ML artifacts are gitignored, so hosted ML reports `available: false` unless
  artifacts are supplied.
- Notifications remain sandboxed by default.
- `docker-compose.yml` exists but was not executed locally because Docker is not
  installed.

See `docs/RENDER_DEPLOYMENT.md` for the legacy steps.

## 2. FloodSafe 2.0 services

Phase 2–6 Express and frontend configuration is prepared in `render.yaml` and
the frontend build. The Express service has `autoDeploy: false`; this session
has not applied the Blueprint or deployed a service. Atlas and signing secrets
are intentional manual Blueprint inputs.

Local run:

```powershell
cd C:\me\code\floodsafe3\server
Copy-Item .env.example .env
npm install
Start-Service MongoDB
npm run dev
```

Health checks:

- Liveness: `GET /api/v2/health/live`
- Readiness: `GET /api/v2/health/ready`
- Summary: `GET /api/v2/health`

## 3. Prepared 2.0 topology (not deployed)

The prepared topology is:

| Resource | Platform | Notes |
|---|---|---|
| React static site | Render static site | Existing `floodsafe-web` |
| Express gateway | Render web service | `floodsafe-express` from `server/`, manual deploy only |
| FastAPI legacy/ML | Render web service | Existing `floodsafe-api` |
| MongoDB | MongoDB Atlas | New 2.0 operational store |
| PostgreSQL | Render managed PostgreSQL | Existing legacy store |

### Required environment variables

Express:

```dotenv
NODE_ENV=production
PORT=10000
HOST=0.0.0.0
API_PREFIX=/api/v2
MONGODB_URI=mongodb+srv://...
CORS_ORIGINS=https://floodsafe-web.onrender.com
LOG_LEVEL=info
TRUST_PROXY=1
RATE_LIMIT_ENABLED=true
SERVICE_VERSION=2.0.0
JWT_ACCESS_SECRET=<at-least-32-random-bytes>
COOKIE_SECURE=true
COOKIE_SAME_SITE=none
FASTAPI_BASE_URL=https://floodsafe-api.onrender.com
```

Phase 2–6 variables are in the service template. Set the same high-entropy
value in Express `JWT_ACCESS_SECRET` and FastAPI `EXPRESS_JWT_SECRET` to enable
the compatibility bridge. The bridge also requires a separate RS256 pair:
FastAPI holds `EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY` and Express holds the
matching `FASTAPI_INTROSPECTION_PUBLIC_KEY`; never reuse the JWT secret for
this pair. Express has a manual `MONGODB_URI` (Atlas). Gemini is
optional and remains in deterministic fallback mode until `GEMINI_API_KEY` is
set manually. Set the frontend's `VITE_EXPRESS_API_BASE_URL` and
`VITE_SOCKET_URL` to the final Express hostname. For unrelated custom domains,
use `COOKIE_SAME_SITE=none`, `COOKIE_SECURE=true`, and exact `CORS_ORIGINS`;
review cookie domain and browser policy before enabling production login.

### Deployment checks

1. MongoDB Atlas network access allows the Render service.
2. `GET /api/v2/health/ready` returns `200`.
3. `GET /api/v2/system/info` reports only implemented capabilities.
4. CORS allows the static site origin.
5. Legacy `/api` still reaches FastAPI.
6. No secrets appear in build logs or the repository.
7. Rollback path: redeploy the previous commit; MongoDB changes must be
   backward-compatible.

`VITE_API_BASE_URL` points to the existing FastAPI `/api`; the Express API base
is configured separately with `VITE_EXPRESS_API_BASE_URL` ending in `/api/v2`.
`VITE_SOCKET_URL` is the Express origin. The prepared static-site Content
Security Policy allows only same-origin resources plus the configured FastAPI,
Express and CARTO tile hosts. Update those entries if service hostnames change.

FastAPI's `EXPRESS_JWT_SECRET` must exactly match Express `JWT_ACCESS_SECRET`;
the Render Blueprint prompts for these as manual secrets. Do not paste either
value in source control. The bridge additionally needs a separate RS256 pair:
put the private key only in FastAPI (`EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY`)
and the public key only in Express (`FASTAPI_INTROSPECTION_PUBLIC_KEY`), with a
matching HTTPS `EXPRESS_AUTH_INTROSPECTION_URL`. See
[`ENVIRONMENT.md`](ENVIRONMENT.md). Set Express `COOKIE_SECURE=true`; use `none` for
cross-site deployment cookies and confirm the browser's third-party cookie
policy before relying on cross-site hosting. Prefer a shared custom site
registrable domain where possible. Confirm Atlas is a replica-set deployment
if atomic cross-document assignment transactions are required; standalone
MongoDB does not provide those transactions and uses reservation recovery.

Before any later deploy, validate Blueprint environment references, Atlas
network access, secure cookie behavior in a real browser, both API origins,
FastAPI bridge claims, health/readiness, static deep links, and the exact CSP.
The Express Render service is configured with `autoDeploy: false`. The
Blueprint has not been applied and no deployment was performed in this work.

## 4. Rollback

- Removing the Express service restores the legacy API topology, but the
  Phase 6 frontend depends on Express authentication for user sessions. Roll
  back the frontend build and Express/FastAPI bridge together; removing Express
  alone will break login and v2 operations.
- Express stores only the new MongoDB domains; its removal does not modify the
  PostgreSQL-owned data schema, although the current Phase 6 browser needs the
  service for authentication and v2 operations.
- Keep `main` at the last verified legacy commit as the fallback.
- Do not run destructive MongoDB migrations without a tested rollback.
- Keep `server/.env` and Atlas credentials outside version control.
