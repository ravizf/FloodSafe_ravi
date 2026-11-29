# FloodSafe Deployment Notes

This document separates the existing deployment preparation from the planned
2.0 deployment. No hosted 2.0 deployment has been executed.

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

## 2. Phase 1 Express service

Phase 1 is local-only. It is not yet added to `render.yaml`, Docker Compose or
the frontend build.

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

## 3. Planned 2.0 deployment (not executed)

When Phase 6/7 is approved, the expected topology is:

| Resource | Platform | Notes |
|---|---|---|
| React static site | Render static site | Existing `floodsafe-web` |
| Express gateway | Render web service | New Node service from `server/` |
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
```

Future phases will add JWT keys, Gemini and Socket.IO configuration. Do not add
them until the corresponding phase is implemented.

### Deployment checks

1. MongoDB Atlas network access allows the Render service.
2. `GET /api/v2/health/ready` returns `200`.
3. `GET /api/v2/system/info` reports only implemented capabilities.
4. CORS allows the static site origin.
5. Legacy `/api` still reaches FastAPI.
6. No secrets appear in build logs or the repository.
7. Rollback path: redeploy the previous commit; MongoDB changes must be
   backward-compatible.

## 4. Rollback

- Phase 1 is additive; removing the Node service does not affect the legacy
  application.
- Keep `main` at the last verified legacy commit as the fallback.
- Do not run destructive MongoDB migrations without a tested rollback.
- Keep `server/.env` and Atlas credentials outside version control.
