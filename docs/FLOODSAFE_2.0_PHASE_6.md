# FloodSafe 2.0 — Phase 6: Frontend integration

## Status

The existing ten React routes remain intact. Express is now the only login and
refresh-token issuer. The frontend uses existing FastAPI/PostgreSQL APIs for
Phase 1 data domains and Express/MongoDB for identity, alerts, incidents,
response teams, live operations events, and advisory AI guidance.

## Authentication and API routing

- Sign-in and citizen registration call `/api/v2/auth/login` and
  `/api/v2/auth/register`; users cannot select a role during registration.
- Express refresh tokens remain in the httpOnly `fs_refresh` cookie. The
  readable double-submit `fs_csrf` cookie is echoed in `X-CSRF-Token` for
  refresh and logout. The access token is held in browser local storage to
  support existing FastAPI bearer requests.
- On resource 401, the frontend refreshes through Express once, then retries
  the original FastAPI or Express request with the new bearer token.
- Vite proxies `/api/v2` and `/socket.io` to Express on port 4000 and legacy
  `/api` resources to FastAPI on port 8000. The specific `/api/v2` rule must
  precede `/api`.

## Existing pages and integrated operations

The original route table is unchanged. The established dashboard, map,
telemetry, prediction, simulator, legacy operations records, advisory centre,
community safety, data management and architecture pages keep their existing
FastAPI APIs. The Emergency Operations page also presents an Express panel
with public flood alerts, authorized incident reporting and permitted incident
feed, manager alert/status controls, incident assignment/status actions,
response-team availability, team creation, and the advisory-only AI safety
assistant. The Phase 1 records remain available alongside the Phase 3 domains;
PostgreSQL and MongoDB ownership is not merged.

The panel hides controls using the current Express role, but backend
authorization remains authoritative. Citizens can submit reports without
reporter or administrative fields, and server projections determine incident
visibility. Public alert/team views use approved fields.

## Live updates

`RealtimeBridge` authenticates Socket.IO with the current access JWT, uses
Socket.IO reconnection backoff, and attempts a cookie refresh when the socket
signals token expiration. Alert, incident, and team events trigger an
operations snapshot refresh. Private incident rooms are not joined by the
general UI; the server authorizes every room join.

The EventEmitter and Socket.IO gateway are process-local. Events have no
persistence or replay; clients reload API snapshots after reconnect.
Multi-instance deployments need a shared adapter and event transport before
they can promise cross-instance delivery.

## Verification

- Focused auth and refresh tests: **4 passed**.
- Focused operations panel tests: **2 passed**, including citizen report
  payload/controls.
- Frontend typecheck and production build passed after integration.
- Full frontend regression results are recorded in
  `docs/FLOODSAFE_2.0_PROGRESS.md` after the final run.
- FastAPI pytest remains environment-blocked as documented in the progress
  report.

## Limits

- Access JWTs remain in local storage for compatibility with existing FastAPI
  bearer calls; this increases exposure if a frontend XSS is introduced.
  Refresh tokens are never stored in JavaScript storage.
- Existing CAP advisory and demonstration response-unit workflows still use
  legacy FastAPI APIs. The Express panel covers Phase 3 FloodAlert and
  ResponseTeam domains without duplicating them in PostgreSQL.
- Frontend unit tests mock API access; live browser-to-Express Socket.IO was
  not exercised in the frontend suite. Gateway behavior is covered by server
  socket client tests.
- AI content is advisory and requires human review.
