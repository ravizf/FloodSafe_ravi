# FloodSafe 2.0 — Phase 8: Deployment readiness

## Prepared, not deployed

`render.yaml` now defines the existing FastAPI/PostgreSQL and frontend services
plus a manual-only (`autoDeploy: false`) Express API service. The Express
service builds with `npm ci && npm run build`, starts with `npm start`, and
uses `/api/v2/health/live` as its liveness check. The Express server has a
graceful shutdown path and readiness endpoint. Static hosting retains SPA
route rewrites and adds CSP, frame, MIME, referrer, permissions, and asset-cache
headers.

The frontend's FastAPI and Express URLs are separate. `VITE_API_BASE_URL`
continues to point at the FastAPI `/api`; `VITE_EXPRESS_API_BASE_URL` points at
Express `/api/v2`; `VITE_SOCKET_URL` identifies the Express Socket.IO origin.
The prepared Render hostnames are explicit in the Blueprint CSP and must be
updated together if Render assigns different names or custom domains.

## Required secrets and services

- Provide `MONGODB_URI` from MongoDB Atlas and configure Atlas network access,
  backups, and a replica-set-capable cluster if assignment ACID transactions
  are required.
- Provide a high-entropy Express `JWT_ACCESS_SECRET` and set FastAPI
  `EXPRESS_JWT_SECRET` to exactly the same value. Keep both in protected
  service configuration, never in the repository or browser bundle.
- Keep `GEMINI_API_KEY` unset for deterministic fallback, or configure it only
  in Express after setting quota and billing controls.
- Set exact `CORS_ORIGINS`; use secure cookies in production and review
  `COOKIE_SAME_SITE` and cookie domain for the chosen origin topology.
- PostgreSQL stays the FastAPI-owned data store; Express/MongoDB stores users,
  refresh-token families, audit logs, flood alerts, incidents and teams.

## Validation and limitations

- `render.yaml` parsed successfully and reports three services plus one
  PostgreSQL database; Express is manual deployment only.
- Express/frontend builds and tests, offline dependency audits, and secret
  scan results are in the progress report.
- No Blueprint apply, Render deployment, production database connection,
  hosted health check, or production cookie/CSP browser test was run.
- FastAPI pytest cannot run until an approved working Python interpreter is
  available. The existing `.venv` references a Windows Store runtime that
  fails to start. No system configuration or global packages were changed.

Phase 8 configuration is prepared only. Deployment remains explicitly
unperformed.
