# FloodSafe 2.0 implementation progress

Updated: 2026-12-02
Branch: `feature/floodsafe-2.0`

## Latest verification update (2026-12-02 continuation)

All **17 Express test files and 140 tests passed** when run one file per
sequential Vitest process with default fork isolation; there were **0 skipped
and 0 failed tests**. Command pattern from `server/`:
`$env:MONGOMS_VERSION='9.0.4'; $env:NODE_OPTIONS='--max-old-space-size=384 --max-semi-space-size=8'; npm.cmd test -- --maxWorkers=1 tests/<file>.test.ts`.
The loop covered every `server/tests/**/*.test.ts` file individually and exited
0 for all 17. MongoDB 9.0.4 was selected explicitly to match the installed
system binary.

| Test file | Passed |
|---|---:|
| `ai.test.ts` | 12 |
| `assignment-replset.test.ts` | 3 |
| `auth.test.ts` | 12 |
| `bridge.test.ts` | 5 |
| `cors.test.ts` | 2 |
| `env.test.ts` | 17 |
| `error-handler.test.ts` | 3 |
| `health.test.ts` | 7 |
| `introspection.test.ts` | 10 |
| `mongo.test.ts` | 1 |
| `operations-rbac-matrix.test.ts` | 5 |
| `operations.test.ts` | 16 |
| `rbac.test.ts` | 14 |
| `realtime.test.ts` | 9 |
| `session-revocation.test.ts` | 13 |
| `session.test.ts` | 9 |
| `system.test.ts` | 2 |
| **Total** | **140** |

The ordinary full-suite run remains **resource-blocked**. Latest exact
command was `$env:MONGOMS_VERSION='9.0.4'; $env:NODE_OPTIONS='--max-old-space-size=768 --max-semi-space-size=16'; npm.cmd test`.
It exited 1: 13 suites passed (93 tests), 2 suites failed, and 2 additional
fork-worker start errors occurred. One suite failed loading `bcrypt.node` with
`The paging file is too small for this operation to complete`; another failed
reading `node_modules/parseurl/index.js` with `EPERM`; two worker spawns failed
with `spawn UNKNOWN` (`errno: -4094`). An earlier thread-pool run had 31 passed
and 109 automatically skipped tests after database `beforeAll` setup failures;
there are no explicit `.skip` tests. A targeted test also hit Node WebAssembly
out-of-memory, and an earlier typecheck attempt hit Go `VirtualAlloc` errno
1455.

Root-cause checks: MongoMemoryServer selected the installed MongoDB 9.0.4 x64
system binary; `MONGOMS_VERSION=9.0.4` removed the version-mismatch warning. No
downloaded MongoDB binary was present in either expected cache path. The x64
Visual C++ runtime v14.50.35719 is installed; `mongod.exe --version` succeeds.
A direct, low-memory `MongoMemoryServer.create()` probe created a temp dbpath,
logged `mongod startup complete`, accepted connections, and stopped cleanly.
The binary, architecture, runtime loader and temp directory work in isolation;
no binary/cache or source change was needed. At measurement, Windows reported
3.33 GB physical memory, 0.45 GB available, 13.33 GB pagefile, 1.60 GB pagefile
available, and 86% memory load; C: had 23.96 GB free. This confirms resource
pressure during the one-process suite, while the isolated per-file runs avoid
it. The exact inner cause of the earlier mongod `fassert()` was not preserved
in a detailed log and remains unproven.

The earlier 109 skips were Vitest's automatic result for tests whose suite
`beforeAll` database startup failed; no test was explicitly skipped or changed.
- Express typecheck from `server/`: passed (exit 0) with
  `$env:GOMAXPROCS='1'; $env:GOGC='10'; $env:GOMEMLIMIT='768MiB'; $env:NODE_OPTIONS='--max-old-space-size=512 --max-semi-space-size=8'; npm run typecheck`.
  A preceding attempt failed with Go `VirtualAlloc` error 1455.
- Express production build from `server/`: passed (exit 0) with
  `$env:GOMAXPROCS='1'; $env:GOGC='20'; $env:GOMEMLIMIT='768MiB'; $env:NODE_OPTIONS='--max-old-space-size=768 --max-semi-space-size=16'; npm run build`.
  An earlier launch attempt failed before compilation with
  `Could not determine Node.js install directory`.
- Frontend tests from `frontend/`: `$env:NODE_OPTIONS='--max-old-space-size=768 --max-semi-space-size=16'; npm test -- --pool=threads --maxWorkers=1 --reporter=dot` passed **23 tests across 10 files** (exit 0).
- Frontend production build from `frontend/`: `$env:NODE_OPTIONS='--max-old-space-size=768 --max-semi-space-size=16'; npm run build` passed (exit 0).
- FastAPI: **blocked, not passed**. From `backend/`,
  `.\\.venv\\Scripts\\python.exe -m pytest -q` exits 1 before Python starts:
  `The file cannot be accessed by the system.` The existing venv points to
  zero-byte WindowsApps aliases. No replacement runtime was installed.
- Real Express–FastAPI integration: **blocked** because pytest cannot start;
  source inspection and historical tests are not current integration proof.
- `npm audit --offline` from `server/` and `frontend/`: **0 vulnerabilities**
  in each; local advisory data may be stale.
- High-confidence scan of tracked source/docs and the committed diff found no
  private keys or provider/GitHub credentials. Local `backend/.env` and
  `frontend/.env` files exist but are ignored and were not read or staged.
- `git show --check HEAD` and `git diff --check` passed. Render YAML parsed with
  `node -e` and the installed `yaml` package:
  3 services and 1 database; Express `autoDeploy` is false. No hosted behavior
  was tested.
- Introspection hardening: the process-local cache now refuses new assertions
  with `503` when all 5,000 slots are occupied by unexpired IDs; live replay
  guards are never evicted. Targeted test: **10 passed**. Key-ring rotation
  permits overlapping `kid`s; cross-replica replay still requires a shared
  atomic store.
- Legacy FastAPI auth remains enabled: repository frontend auth calls Express,
  while its `/api` resource client sends Express bearer tokens to linked
  PostgreSQL routes. Tests, Swagger/docs, ingestion clients and unknown external
  clients also require assessment. No external-client inventory or production
  access logs are available; external use is unknown, not zero. See the route
  inventory in `FINAL_ACCEPTANCE_REPORT.md`. No authentication path was disabled.
- Express/FastAPI real integration cases were not rerun because pytest could not
  start. Existing real tests cover active linked role-capping, suspended,
  changed-role, revoked, removed-link and unlinked cases, connection failure,
  foreign service assertion, repeat exchange, and PostgreSQL non-writeback.
  They do not prove a real HTTP timeout or malformed Express body; some mocked
  bridge coverage exists, but this audit cannot execute it.
- The Render Blueprint has a single `floodsafe-express` free service definition,
  no explicit autoscaling/replica count, and no Redis. It is not deployed; live
  instance count is unknown. Multi-instance replay protection is not solved.

For a single-command Express run, use a machine with more available virtual
memory or an approved larger pagefile; the safe per-file serial workaround
passed all tests here. Do not alter system settings without approval. For
FastAPI, make an approved x64 CPython 3.13 runtime available and use a separate
`backend/.venv-phase9`.

Full release remains **not accepted**: FastAPI regression and live boundary
tests are blocked, legacy-auth retirement evidence is incomplete, and hosted
validation remains open. No Git history or deployment action occurred during
this continuation.

## Historical authentication boundary hardening milestone (2026-12-01)

The test result and live integration claims in this milestone were obtained in a
previous environment and could not be reproduced in the 2026-12-02 audit; see
the latest verification update at the top of this document.

At that milestone the Express → FastAPI trust boundary was reported as
verified end-to-end. FastAPI is designed not to trust an Express JWT on
signature alone: it calls Express introspection over HTTP with a short-lived
RS256 service assertion bound to the exact token, then requires the confirmed
current user, role, `legacySub` and live refresh family to match the signed
claims. The current environment could not rerun that boundary test.

- Access tokens now carry `sid` (the refresh-token family id). Introspection
  rejects revoked/expired families, reused refresh tokens, suspended accounts,
  changed roles, changed/removed legacy links, and tokens without a family.
- Logout revokes the family by refresh cookie or by the access token's `sid`
  when the cookie is absent.
- FastAPI fails closed (`503`) on introspection timeout, connection failure,
  non-200 response, malformed body or invalid service assertion. `{active:false}`
  becomes `401`. There is no signature-only fallback.
- The RS256 service-assertion key pair is separate from the HS256 access-token
  secret. The private key exists only in FastAPI configuration; Express holds
  only the public key. Production rejects a missing or weak key.
- Real integration test: `backend/tests/test_express_integration.py` starts the
  real Express app and MongoDB, then drives FastAPI through live introspection.
  It is not mocked.
- Historical local verification: **Express 121 passed / 16 files**, **FastAPI 64
  passed** (35 legacy + 20 bridge + 9 integration), **frontend 20 passed / 10
  files**, typecheck/build/`git diff --check`/secret scan/offline audits all
  clean. Exact commands and residual risks are in
  [`FINAL_ACCEPTANCE_REPORT.md`](FINAL_ACCEPTANCE_REPORT.md) and
  [`ENVIRONMENT.md`](ENVIRONMENT.md).
- Remaining gap: legacy FastAPI `/api/auth` login/refresh and legacy JWT
  acceptance are still enabled. The staged cutover is not complete, so Express
  is not yet the single issuer across the whole deployment.

## Phase 3 acceptance status

**Express operational security and consistency were accepted at the earlier
milestone.** Current FastAPI regression is blocked before Python starts; the
prior 64-test report is historical and is not current verification.

### Exact verification results (Phase 3 snapshot)

> Current counts after authentication hardening are in the section above and in
> [`FINAL_ACCEPTANCE_REPORT.md`](FINAL_ACCEPTANCE_REPORT.md). The FastAPI block
> described below no longer applies.

- `server/npm test`: **112 passed**, **15 test files passed** (final audit run).
  Includes Phase 2
  auth/RBAC, Phase 3 operational APIs, the four-role route matrix, and three
  replica-set assignment transaction tests.
- `server/tests/operations-rbac-matrix.test.ts`: **5 tests passed**. Four
  authenticated-role cases plus anonymous access exercise all 16 operational
  routes. Across role cases, the matrix sends 31 requests per role, including
  allowed/denied actions, ownership, sensitive fields, invalid transitions and
  malformed IDs; anonymous coverage sends 16 more requests (140 total).
- `server/tests/assignment-replset.test.ts`: **3 passed**: successful
  transaction assignment, rollback restoring team availability after failed
  incident claim, and concurrent contention.
- `server/npm run typecheck`: passed using serial low-memory environment
  (`GOMAXPROCS=1`, `GOGC=20`, `GOMEMLIMIT=1536MiB`). An unconstrained attempt
  failed with Windows `VirtualAlloc` errno 1455; the constrained final run
  completed without compiler errors.
- `server/npm run build`: passed separately with the same memory constraints.
- `frontend/npm test`: **20 passed**, **10 files passed**; existing ten routes
  remain covered.
- `frontend/npm run build`: passed (Vite production output generated).
- `git diff --check`: passed; Git printed existing LF-to-CRLF conversion
  warnings.
- Secret-pattern scan: **no matches** for private key blocks or common provider
  credential formats. Local `.env` files and dependency/build folders excluded.
- FastAPI regression: **blocked, not passed**. Exact final audit commands
  `backend/.venv/Scripts/python.exe -m pytest -q` and
  `backend/.venv/Scripts/pytest.exe -q` each exit 101 before Python starts with
  `Unable to create process ... The file cannot be accessed by the system.`
  `backend/.venv/pyvenv.cfg` points to the Windows Store Python 3.13.14 runtime
  under `AppData\Local\Microsoft\WindowsApps`; both `python.exe` and
  `python3.exe` aliases there are zero bytes. `py` is not installed, and
  `uv python list --only-installed` returned no runtime. No system settings
  were changed and no packages or executables were installed.

## Phase 3 security and consistency

- Public alert projections exclude issuer and station references. Public team
  projections exclude member names and current assignment. Citizen incident
  list/detail projections omit assignment references.
- Reporters derive from the authenticated user; citizens can only read their
  own incidents and cannot patch/status/assign. Field responders can update
  observation fields only; management fields are restricted.
- The new explicit route matrix covers every current alert, incident, team,
  assignment, status, and availability route for anonymous and each of the four
  roles. It checks allowed and denied access, owner/foreign incident reads,
  sensitive field restrictions, invalid ObjectIds, and invalid alert and
  incident transitions. Alert status transitions now reject reactivation of a
  terminal alert; team update validation no longer injects a default
  `AVAILABLE` status into a partial update.
- FastAPI station IDs are numeric and validated via `FASTAPI_BASE_URL` with a
  three-second timeout. 404, service failure, connection error, timeout,
  malformed JSON, and mismatched station ID fail safely. Tests mock the service;
  live FastAPI behavior is not verified.
- Replica-set/sharded deployments use Mongo transactions. Standalone uses
  conditional reservation, a two-minute lease, compensating release, idempotent
  assignment requests, and `reconcileExpiredAssignments`. Tests cover expired
  orphan cleanup, committed assignment preservation, concurrent reconciliation,
  failed claim compensation, and repeated assignment. Standalone is not
  multi-document ACID. There is no background worker: reconciliation runs before
  assignments or may be invoked explicitly, so recovery waits for a subsequent
  request or explicit invocation.

## Remaining project phases

- Phase 4 Socket.IO/EventEmitter gateway and tests implemented. Phase 6 now
  includes a client socket bridge with refresh/reconnect snapshot reload.
- Phase 5 Gemini backend integration and safety tests implemented and verified.
- Phase 6 frontend integration implemented and verified; existing routes remain.
- Phase 7 Express security/QA completed; the FastAPI bridge least-privilege
  repair has regression cases but remains unverified due to the unavailable
  Python runtime.
- Phase 8 deployment preparation and environment documentation completed;
  deployment has not been performed.

## Next exact steps

1. Phase 3 Express operational security and consistency were accepted in the
   earlier milestone. FastAPI pytest is currently blocked before Python starts;
   do not treat the prior 64-test report as current verification.
2. Phase 4 server implementation, Phase 5 Gemini backend, Phase 6 frontend,
   Phase 7 Express QA, and Phase 8 deployment preparation are recorded below.
   Release gates include the FastAPI regression rerun, evidence-based legacy-auth
   migration and hosted integration checks.
3. Preserve the standalone MongoDB limitation: it is not multi-document ACID
   and recovery is on-demand, not a scheduled worker.
4. Do not commit, push, merge, deploy, or begin deployment execution without
   explicit approval.

## Phase 4 milestone (verified 2026-11-30)

- Added Socket.IO 4.8.4 runtime dependency and socket.io-client 4.8.4 dev
  dependency.
- Integrated the gateway with the existing Express HTTP server and graceful
  shutdown. Domain routes publish resource IDs/actions through a process-local
  EventEmitter after successful persistence/audit operations.
- JWT handshake checks use the Phase 2 verifier, require active DB user and
  matching DB role, and disconnect at access-token expiry.
- All 8 socket integration tests passed. Full Express suite after Phase 4:
  **97 passed across 13 files**. Typecheck and production build passed
  separately under memory-capped TypeScript Go runtime settings.
- `docs/FLOODSAFE_2.0_PHASE_4.md`, API/architecture/security/testing docs,
  README, and realtime README now document event scopes and limits.
- No distributed Socket.IO adapter, persisted event queue, replay buffer, or
  frontend socket client is implemented; these are documented scaling and
  Phase 6 limitations.

## Phase 5 milestone (verified 2026-11-30)

- Added fixed-host, backend-only Gemini Interactions REST integration, strict
  input/output schemas, 96 KB response cap, bounded request timeout, 10/minute
  per-client limiter, `store:false`, deterministic fallbacks, and `ai:use`
  authorization.
- Added flood summary, access-scoped incident summary, non-binding response
  suggestions, and citizen safety guidance routes. Every response sets
  `advisoryOnly:true` and `humanReviewRequired:true`; no route changes
  operational state or performs dispatch.
- Gemini provider mock suite: **12 passed**. Complete Express suite after
  Phase 5: **109 passed across 14 files**. Typecheck and Express production
  build passed separately with constrained compiler memory settings.
- `GEMINI_API_KEY` is server-only and blank by default. No live Gemini API call
  or live key was used during tests.
- `docs/FLOODSAFE_2.0_PHASE_5.md`, API/security/architecture/testing docs and
  README describe the implementation, risk and configuration.
- Remaining Phase 5 limitations: no live provider smoke test, no distributed
  AI rate limiter, and no frontend assistant UI (Phase 6).

No Git history changes or deployments are authorized. Do not commit, push,
merge, reset, revert, stash, clean, or switch branches.

## Final completion continuation (2026-12-02)

The worktree was rechecked before this documentation update: branch
`feature/floodsafe-2.0`, HEAD `6a1bf0285a030f276aca1e63d3127f97816ad124`,
with seven existing documentation files modified and no source changes. The
Codex-managed trusted runtime available on this machine is CPython 3.12.14
x64; it does not meet the Python 3.13 requirement of the broken project venv.
It was not used to replace or emulate the configured interpreter, and no
packages were installed. Keep FastAPI and real Express–FastAPI tests blocked
until an approved x64 CPython 3.13 runtime is available; create a separate
`backend/.venv-phase9` and leave `backend/.venv` untouched.

The legacy-auth inventory was reviewed. Repository frontend login, registration,
refresh, `/me`, and logout use Express, but the FastAPI legacy JSON login,
OAuth2 form token, refresh, logout, legacy JWT verification, PostgreSQL-owned
admin/security operations, and ingestion key/legacy-token path remain. The
process-local legacy endpoint counter is not a production usage inventory and
does not identify clients. Obtain production ingress/access logs, a client
registry, IoT/CLI/partner owner confirmations, a verified account-link plan,
observation window, and rollback approval before any auth cutover. External
client usage remains unknown, not zero.

Replay protection is process-local, atomically consumes at most 5,000 live
assertion IDs, and returns `503` rather than evicting a live guard at capacity.
The unapplied Render configuration contains one Express service definition but
does not set a replica count; actual deployment topology is unknown. A
multi-instance deployment needs an explicit single-instance restriction or
approved shared atomic replay storage and multi-instance tests. No Redis or
other shared store is configured.

The current disposition is **NOT ACCEPTED**. The requirement-by-requirement
status, exact evidence, and next actions are in
[`FINAL_ACCEPTANCE_REPORT.md`](FINAL_ACCEPTANCE_REPORT.md). The required
user/environment action is to provide an approved CPython 3.13 runtime and
production auth usage evidence; no Git history or deployment action occurred.

## Earlier release audit (superseded by the hardening section above)

Final audit report: [`FINAL_ACCEPTANCE_REPORT.md`](FINAL_ACCEPTANCE_REPORT.md).

- This entry records the pre-hardening audit. Current counts and the verified
  introspection boundary are in the section at the top of this page.
- At that time `server/npm test` reported **112 passed across 15 files**; a later
  snapshot reported **121 passed across 16 files**. Current Express count is in
  the verification update at the top of this document.
- Frontend suite: **20 passed across 10 files**; production build passed.
- Offline npm audits reported **0 locally known vulnerabilities**; `git diff
  --check` and the credential-pattern scan were clean.
- FastAPI pytest was blocked at that time and was previously reported as
  recovered with 64 passes, including 9 real Express → FastAPI introspection
  cases. The current environment cannot reproduce that result; see the latest
  runtime diagnosis above.
- The frontend still keeps the short-lived access JWT in `localStorage` for
  legacy FastAPI compatibility; this remains an XSS-impact trade-off.
- Legacy FastAPI `/api/auth` login/refresh and legacy JWT acceptance remain
  enabled, so Express is not yet the single issuer across the deployment.
- No hosted full-stack workflow, production cookie/CORS/CSP check, live Gemini
  call, deployment, penetration test, or load test was performed. Render's
  FastAPI/frontend auto-deploy settings require review before applying the
  Blueprint.
- No commit, push, merge, reset, revert, stash, clean, or deployment occurred.

**Disposition: authentication boundary accepted; full release not yet
accepted.** Complete the legacy-auth cutover and hosted integration checks
before claiming final acceptance. See the audit report for exact commands,
evidence and remaining risks.

## Phase 6 milestone (verified 2026-11-30)

- Frontend login and citizen registration now use Express v2 auth. Refresh
  credentials remain in the httpOnly cookie; the browser echoes the CSRF
  cookie for refresh/logout. Access JWT is retained for existing FastAPI
  Bearer calls and no refresh token is stored in localStorage.
- Vite routes `/api/v2` and `/socket.io` to Express while retaining `/api` to
  FastAPI. `VITE_SOCKET_URL` supports a separate production Express origin.
- Existing ten frontend routes remain in place. The existing Emergency
  Operations route now includes an Express panel for public alert data,
  authorized incident reporting/feed and coordination, team availability and
  creation, and advisory-only AI safety guidance. It retains the original
  FastAPI/PostgreSQL operations tools.
- Socket.IO client authenticates using the Express access JWT, reconnects with
  backoff, retries cookie refresh on token expiry, and refreshes snapshots
  after a reconnect or operational event.
- Focused auth/refresh tests: **4 passed**. Focused operations panel tests:
  **2 passed**. Full frontend suite: **20 passed across 10 files**. Frontend
  production build passed.
- Fixed Express CORS allowed headers to include `X-CSRF-Token` and added
  configured-origin preflight regression coverage. System/root service phase
  metadata now reports Phase 6 instead of stale Phase 4/2 messaging.
- Residual integration limitation: access JWT remains in localStorage for
  legacy FastAPI compatibility. Socket/event delivery is live-only and
  process-local; no live frontend-to-hosted-service end-to-end test was run.
- Phase 7 Express QA and Phase 8 deployment preparation are recorded below;
  FastAPI compatibility verification remains blocked and deployment has not
  occurred.

## Phase 7 milestone (verified 2026-12-01)

- Final Express suite after CSRF CORS, service metadata and role-claim changes: **112
  passed across 15 files**. This includes 140 role-matrix requests across all
  16 operational routes, transaction assignment tests, auth/RBAC/audit,
  realtime, AI, and 2 CSRF CORS preflight tests.
- Express `npm run typecheck` and `npm run build` passed sequentially with
  `GOMAXPROCS=1`, `GOGC=20`, and `GOMEMLIMIT=1536MiB`.
- Frontend final suite: **20 passed across 10 files**. `npm run build` passed
  with `NODE_OPTIONS=--max-old-space-size=384`. The unconstrained retry before
  that failed from Node heap OOM while Windows reported only about 424 MB free;
  no unnecessary process was running to close. The low-memory build completed.
- `npm audit --offline` reported **0 vulnerabilities** in each of `server/`
  and `frontend/` using local npm audit data.
- `git diff --check` exited 0 (only line-ending conversion warnings).
- Secret-pattern scan: **0 high-confidence credential matches**. Local `.env`,
  dependencies, virtual environments and build output were excluded.
- Security review fixed the missing `X-CSRF-Token` in the Express CORS allow
  headers and added its browser preflight regression test. Helmet, server-side
  role checks, payload projections, token/cookie log redaction, generic client
  errors, and strict static CSP configuration were reviewed.
- Bridge security review found FastAPI previously trusted the linked
  PostgreSQL role even when the Express `appRole` was lower privilege. Field
  responder and citizen Express tokens now receive legacy `VIEWER`; FastAPI
  validates the signed role pair and uses an in-memory role view without
  persisting it. The bridge suite now has **20 cases**, all passing.
- FastAPI pytest was blocked at the time of this milestone and was previously
  reported as recovered. That historical pass is not reproduced in the current
  environment; see the latest runtime diagnosis above.
- Residual security/QA limits: access JWT remains in localStorage for existing
  FastAPI Bearer calls; no third-party penetration/load test or hosted browser
  test was run. See [Phase 7 report](FLOODSAFE_2.0_PHASE_7.md).

## Phase 8 milestone (prepared and verified 2026-12-01; not deployed)

- `render.yaml` includes FastAPI, React static hosting, and Express services;
  Express `autoDeploy` is false and requires manual deployment. YAML parsing
  succeeded: 3 services and 1 PostgreSQL database.
- Prepared separate frontend FastAPI and Express API base settings, Express
  Socket.IO origin, secure cookie/CORS settings, manual Atlas and JWT secret
  inputs, FastAPI bridge secret coordination, liveness health check, CSP and
  SPA rewrite. Added environment and rollback instructions to setup,
  deployment and Render deployment docs.
- Express production shutdown, readiness, and logging implementations are
  present and documented. No Blueprint was applied and no deployment or live
  database connection occurred.
- [Phase 8 report](FLOODSAFE_2.0_PHASE_8.md) lists post-authorization checks.

## Current completion status

Phases 3–8 have implementation and historical local verification milestones
recorded. In the latest audit, Express and frontend checks passed, but FastAPI
pytest and the real Express→FastAPI integration harness could not run because
the configured Python runtime is inaccessible and official runtime downloads
failed DNS resolution. The legacy-auth cutover, external-client inventory,
hosted browser/deployment verification and access-token/localStorage trade-off
remain open. Full release is not accepted. Production deployment remains
unperformed by design.

### Next exact steps

1. Complete the staged legacy-auth cutover: block legacy FastAPI login/refresh at
   the gateway, then retire legacy JWT acceptance. Record the compatibility
   window and rollback plan.
2. Decide whether Express should re-check the refresh family per request rather
   than waiting for access-token expiry; if so, add the family check and tests.
3. With explicit deployment authorization, apply the Render Blueprint, supply
   protected Atlas/JWT secrets, validate cookie/CSP/CORS behavior in a browser,
   and run hosted health/readiness checks. Do not deploy without that approval.
4. Keep MongoDB standalone transaction limitations, process-local realtime
   delivery, process-local assertion replay (shared storage needed for multiple
   instances), localStorage access-token tradeoff,
   and no live Gemini test documented until those are changed and verified.
