# FloodSafe 2.0 — Phase 3 Flood Operations

## Ownership

Express/MongoDB owns FloodAlert, Incident, and ResponseTeam. FastAPI/PostgreSQL
continues to own stations, readings, predictions, and advisories. Alerts store a
numeric PostgreSQL station ID as a stable string reference; Express checks it
through `GET {FASTAPI_BASE_URL}/api/stations/{station_id}` with a 3 second
timeout. A 404 is reported as missing station; timeout and other service errors
fail closed with 503. No station records are copied into MongoDB.

Public alert responses expose only the title, description, severity, affected
area and coordinates, status, issue time, and expiry. Issuer and PostgreSQL
station reference are returned only to authenticated alert managers.
Public team responses expose team identity, name, region, and availability;
member names and current incident assignment are withheld. Citizen incident
lists and details omit team assignment references.

## API

| Method | Endpoint | Authorization |
|---|---|---|
| GET | `/api/v2/alerts[?page&limit&status&severity&from&to]` | Public sees active, unexpired; alert managers can filter history |
| GET | `/api/v2/alerts/:id` | Public active only; managers full lifecycle |
| POST | `/api/v2/alerts` | `alert:manage`; validates station reference |
| PATCH | `/api/v2/alerts/:id` | `alert:manage` |
| PATCH | `/api/v2/alerts/:id/status` | `alert:manage`; `DRAFT→ACTIVE/CANCELLED`, `ACTIVE→RESOLVED/EXPIRED/CANCELLED`; terminal states cannot transition |
| GET | `/api/v2/incidents[?page&limit&status&severity&from&to]` | Authenticated; records scoped by role |
| GET | `/api/v2/incidents/:id` | Owner, assigned field responder, or operational manager |
| POST | `/api/v2/incidents` | Any authenticated role; reporter is always JWT user |
| PATCH | `/api/v2/incidents/:id` | `incident:manage`; strict schema rejects reporter/status/assignment fields |
| PATCH | `/api/v2/incidents/:id/assign` | `team:manage` |
| PATCH | `/api/v2/incidents/:id/status` | `incident:manage`; transition checked |
| GET | `/api/v2/teams[?page&limit&region&status]`, `/api/v2/teams/:id` | Public team directory |
| POST | `/api/v2/teams` | `team:manage` |
| PATCH | `/api/v2/teams/:id` | `team:manage` |
| PATCH | `/api/v2/teams/:id/availability` | `team:manage` |

Zod schemas are strict; page size max is 100; invalid ObjectIds are rejected;
responses are bounded `{item}` or `{items,page,limit,total,pages}` envelopes.

## Roles and workflows

| Capability | Admin | Emergency authority | Field responder | Citizen |
|---|---:|---:|---:|---:|
| User administration | yes | no | no | no |
| Alert management | yes | yes | no | no |
| Incident operations | yes | yes | yes | report/read own |
| Team management/assignment | yes | yes | no | no |
| Public reads and AI | yes | yes | yes | yes |
| Audit reads | yes | yes | no | no |

Incident transitions: `REPORTED→OPEN/IN_PROGRESS/CLOSED`, `OPEN→IN_PROGRESS/CLOSED`,
`IN_PROGRESS→RESOLVED`, `RESOLVED→CLOSED`; CLOSED is terminal. Citizens can
create reports and view their own records. Reporter identity is set server-side;
strict input rejects identity, assignment, and status injection. Citizen detail
omits team assignment. Field responders see only their reports or incidents
assigned to teams whose member list contains their account name.

Assignment uses conditional atomic writes. Replica-set/sharded MongoDB uses a
transaction; standalone MongoDB uses conditional team reservation followed by
conditional incident claim and compensating release on claim failure. The
standalone fallback is not a cross-document transaction. Reservations carry a
two-minute lease and `reconcileExpiredAssignments` checks expiry: it releases a
reservation when no incident points back to the team, and clears only the lease
when the incident confirms the committed assignment. Reconciliation is invoked
before assignment attempts; it is not a background worker, so recovery requires
a subsequent assignment request or an explicit service invocation.

Alert status transitions are checked against a typed server-side transition
table. Draft alerts may be activated or cancelled; active alerts may be
resolved, expired, or cancelled. Resolved, expired, and cancelled alerts are
terminal. Expiration processing marks active alerts expired when their expiry
time passes.

## Indexes and security

Flood alerts index status/issue time, expiry, severity/status and station ID.
Incidents index unique incidentId, status/created, severity/created, assigned
team and reporter. Teams index unique teamId, availability/region and assignment.
Schemas use enums, strict mode, bounded fields, timestamps and safe JSON
serialization. Operational mutations use the existing Phase 2 audit service.

## Setup and tests

Configure `FASTAPI_BASE_URL` in `server/.env` (defaults to
`http://127.0.0.1:8000`); run FastAPI and MongoDB, then from `server/` run
`npm install`, `npm run dev`. Checks: `npm test`, `npm run typecheck`,
`npm run build`. FastAPI-owned API behavior remains in `docs/API.md`.

Limitations: assignment fallback cannot guarantee atomicity across MongoDB
documents; audit write errors are non-fatal per Phase 2 policy. AI, realtime,
and frontend migration are outside this phase.

## Phase 3 acceptance verification (2026-11-30)

- Express test suite: **89 passed across 12 test files**, including Phase 2
  regression tests and Phase 3 operational/transaction suites.
- Dedicated RBAC route matrix: **5 passed** (anonymous and four role cases),
  spanning all 16 registered operations routes. Role cases exercise 31 calls
  each and anonymous coverage exercises 16 (140 total), including authorization,
  ownership, sensitive fields, invalid IDs, and invalid alert/incident
  transitions.
- Replica-set transaction suite: **3 passed**, covering success, rollback and
  availability restoration, and concurrent contention.
- Typecheck and Express production build passed separately with constrained
  TypeScript Go runtime memory settings. An unconstrained compiler invocation
  can fail on this Windows host with `VirtualAlloc` errno 1455.
- Frontend: **16 tests passed across 8 files**; production build passed.
- `git diff --check` passed; secret-pattern scan found no credential matches.
- FastAPI pytest remains **environment-blocked and unverified**. The checked-in
  virtual environment references a missing Windows Store Python executable;
  see `docs/FLOODSAFE_2.0_PROGRESS.md` for exact attempted commands/evidence.

Phase 3 is accepted for Express operational security and consistency. This
acceptance does not claim that the FastAPI test suite passed or that standalone
MongoDB provides multi-document ACID transactions.
