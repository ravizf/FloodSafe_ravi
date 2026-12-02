# FloodSafe 2.0 — Final Release Audit and Acceptance

Audit date: 2026-12-02
Branch: `feature/floodsafe-2.0`
Disposition: **Full release not accepted**

## Current verification update (2026-12-02 continuation)

The latest Express verification ran every test file in a separate sequential
Vitest process with default fork isolation: **140 tests passed across 17 files,
0 skipped, 0 failed**. The ordinary full-suite run remains resource-blocked:
it exited 1 with 13 suites passed (93 tests), 2 suites failed and 2 worker-start
errors. Windows reported “The paging file is too small” while loading
`bcrypt.node`, `EPERM` reading `node_modules/parseurl/index.js`, and child
`spawn UNKNOWN` (`errno: -4094`). An earlier attempt reported 31 passed and 109
automatic skips after suite setup errors. A direct low-memory mongod probe
started and stopped MongoDB 9.0.4 successfully from a writable temp dbpath.
The x64 Visual C++ runtime v14.50.35719 is installed; the binary is Win32 x64,
and `--version` succeeds. The test suite selected that installed system binary
explicitly with `MONGOMS_VERSION=9.0.4`; no downloaded binary existed in the
MongoMemoryServer cache. This points to host process/virtual-memory pressure,
not a demonstrated binary or temp-permission fault. Resource readings were
3.33 GB physical, 0.45 GB available, 13.33 GB pagefile, 1.60 GB available in
pagefile, 86% memory load and 23.96 GB free disk. The precise inner cause of the
earlier mongod `fassert()` was not retained; the safe per-file serial run passed.
Express typecheck and production build passed separately. Frontend passed 23
tests across 10 files and its production build. Offline dependency audits
reported zero known vulnerabilities. The project Python launcher still fails
before Python starts with “The file cannot be accessed by the system”; FastAPI
tests and the real Express–FastAPI boundary are blocked, not passed. Historical
FastAPI totals (64/69) are inconsistent and neither was reproduced.
Exact commands and limitations are in the progress log.

The service-assertion replay cache now fails closed with `503` at its 5,000 live
entry capacity instead of evicting unexpired replay guards. A regression test
covers saturation. Key ID overlap is supported through the configured key ring.

## Acceptance levels (latest continuation)

| Level | Status | Evidence / remaining gate |
|---|---|---|
| A. Implementation complete | Implemented with known migration gaps | Phases 1–8 functionality and documentation are present; legacy FastAPI issuance/acceptance remains by design, and no external-client inventory is available. |
| B. Automated local verification complete | **Not complete** | All 140 Express tests passed when run in separate serial processes; the ordinary full-suite run remains pagefile-limited. Frontend tests/build and Express typecheck/build passed. FastAPI and real bridge tests are blocked before Python starts. |
| C. Security hardening complete | **Not complete** | Legacy auth remains, replay prevention is process-local, access JWTs remain in localStorage, and the current real bridge regression could not be rerun. |
| D. Hosted validation complete | **Not performed** | Render YAML parsed locally only; no deployed service, hosted browser flow, penetration test or load test was run. |
| E. Ready for production release | **No** | Release remains not accepted until the critical regression, migration, replay-topology and hosted validation gates are resolved. |

Minimum local environment action: use the documented per-file Express test
command or provide more available virtual memory for the full-suite run;
provide an approved x64 CPython 3.13 runtime for FastAPI. Do not replace
`backend/.venv`; create `backend/.venv-phase9` after Python is available.
Production auth migration additionally requires FastAPI/ingress usage logs, a
client registry, written owner confirmation, verified account-linking and an
approved rollback window. Multi-instance replay protection requires either
approved shared atomic storage or an explicit single-instance deployment
constraint. The available Codex-managed Python runtime is CPython 3.12.14 x64,
not the required 3.13 runtime, and was not substituted for the broken project
environment.

## Requirement-by-requirement completion checklist

| Requirement | Evidence | Status | Blocker / exact next action |
|---|---|---|---|
| Preserve current Git state | Branch `feature/floodsafe-2.0`, HEAD `6a1bf0285a030f276aca1e63d3127f97816ad124`; seven documentation-only modifications; no source edits in this continuation. | PASS | None. No history or deployment action occurred. |
| Express tests | All 17 test files passed separately in sequential Vitest processes: 140 passed, 0 skipped, 0 failed. | PASS | Combined `npm test` remains host resource-blocked: paging-file exhaustion, module-read `EPERM`, and worker `spawn UNKNOWN`. Keep using per-file serial execution or use a host with more available virtual memory. |
| Express typecheck and production build | Latest separately executed commands exited 0; exact low-memory settings are recorded in the progress document. | PASS | Results predate this docs-only continuation; rerun after source changes. |
| Frontend tests and production build | Latest run: 23 tests across 10 files; build exited 0. | PASS | Results predate this docs-only continuation; no frontend source changes occurred. |
| Python 3.13 and FastAPI regression | Existing `backend/.venv` cannot start because its configured WindowsApps Python aliases are zero-byte files. Available trusted Codex runtime is 3.12.14 x64. | BLOCKED | Provide an approved x64 CPython 3.13 runtime. Create separate `backend/.venv-phase9`, install `backend/requirements.txt`, then run `python -m pytest -q` there. Do not replace `backend/.venv`. |
| Real Express–FastAPI boundary suite | Real integration harness exists, but FastAPI pytest cannot start in this environment. Historical runs are not current proof. | BLOCKED | Run the real integration tests in the recovered Python environment; do not count mocked bridge cases as a substitute. |
| Express session revocation and role/account checks | Express middleware and introspection re-read current user status/role and check the live refresh-token family; `session-revocation.test.ts` passed within the 140-test result. | PASS | FastAPI’s actual boundary behavior remains unverified until its real integration suite runs. |
| Legacy authentication migration | Repository inventory shows frontend authentication uses Express, while legacy FastAPI issuance/acceptance, Swagger/CLI/docs, PostgreSQL user administration, and ingestion compatibility remain. | NEEDS APPROVAL | External use is unknown. Obtain production ingress/access logs, client registry, owner confirmations (including IoT/CLI/partners), account-link verification, observation window, and rollback approval before cutover. |
| Assertion replay protection at deployment scale | Express cache is atomic only within one process, stores at most 5,000 live IDs, and fails closed with 503 when full. Render defines one Express service but no replica count; deployment is unapplied and live topology is unknown. | NEEDS APPROVAL | Constrain deployment to one instance explicitly or approve and implement shared atomic replay storage, then test multi-instance replay. No Redis is configured. |
| Frontend access-token storage | Refresh uses an httpOnly cookie and CSRF checks; access JWT remains in `localStorage` for FastAPI bearer and socket compatibility. | NEEDS APPROVAL | Accept this documented XSS impact or approve a memory-only/BFF migration and test cross-tab behavior. Browsers without Web Locks have only same-tab refresh coordination. |
| Migrations and database ownership | PostgreSQL migrations are present; MongoDB owns Phase 2/3 identities and operational entities. No migration rehearsal or live DB schema check ran in this environment. | BLOCKED | Run migration/schema checks with approved isolated PostgreSQL and MongoDB environments before release. |
| Hosted/browser/load/security validation | Render YAML was parsed locally; no deployment, hosted browser flow, penetration test, or load test was performed. | BLOCKED | Obtain explicit deployment/security-test authorization and perform the documented hosted validation. |
| Release acceptance | FastAPI regression, live bridge, legacy-auth evidence, replay topology, migration rehearsal and hosted validation remain open. | FAIL | Release is **not accepted**. Resolve the blockers above and rerun the release gate. |

### Current user action required

Provide or approve access to a trusted x64 CPython 3.13 runtime (or its official
distribution source) so a separate `backend/.venv-phase9` can be created and
the FastAPI plus real Express–FastAPI tests can run. Separately, arrange access
to production auth/ingress usage logs and a client registry, and obtain client
owner confirmation. No approval is requested to change production behavior in
this continuation.

## Current Phase 9 follow-up: Python runtime and legacy auth inventory

### Python runtime diagnosis

The configured interpreter is not a functioning Python installation. The
existing `backend/.venv/pyvenv.cfg` names Python 3.13.14 under
`%LOCALAPPDATA%/Microsoft/WindowsApps/PythonSoftwareFoundation.Python.3.13_...`.
The venv launcher exists, but the base `python.exe` and `python3.exe` entries
are zero-byte WindowsApps execution aliases. Running
`backend/.venv/Scripts/python.exe -m pytest -q` exits before Python starts with
“The file cannot be accessed by the system.”

The installed `uv 0.11.4` reports no managed runtimes. Its available manifest
does not include 3.13.14; an attempt to install available CPython 3.13.12 into
the ignored `backend/var/phase9-python` directory, with registry registration
disabled, failed after retries because DNS could not resolve the official
Astral/GitHub download hosts. No runtime or packages were installed, no global
settings were changed, and the existing `.venv` was left intact. FastAPI pytest
and its integration harness therefore remain **blocked**.

Minimum user action: make an approved x64 CPython 3.13 runtime available on this
machine or allow access to the official uv/Python distribution host, then
create a *new* project-local environment (do not replace `backend/.venv`) and
install `backend/requirements.txt` there. Re-run from `backend/`:

```powershell
.\.venv-phase9\Scripts\python.exe -m pytest -q
```

### Legacy-auth route and client inventory

Evidence inspected: `backend/app/api/auth.py`,
`backend/app/core/dependencies.py`, FastAPI route modules, frontend API/auth
clients, tests/fixtures, README/API/architecture docs, `render.yaml`, and the
legacy-use monitor. Roles below are legacy PostgreSQL roles `ADMIN`,
`RESPONDER`, and `VIEWER`. The FastAPI bridge maps Express roles as
`ADMINISTRATOR → ADMIN`, `EMERGENCY_AUTHORITY → RESPONDER`, and both
`FIELD_RESPONDER` and `REGISTERED_CITIZEN → VIEWER`.

| FastAPI route/token | Current in-repository consumer | Role/access rule | Express equivalent | Migration requirement / evidence |
|---|---|---|---|---|
| `POST /api/auth/login` (JSON username/password) | Legacy FastAPI clients, test fixtures and documentation. Current frontend login calls Express instead. | Public login, existing active PostgreSQL users only. | `POST /api/v2/auth/login` (email/password). | Provision/migrate each identity and establish a verified one-to-one `legacyUserId`; no automatic email linking or password/session transfer exists. |
| `POST /api/auth/token` (OAuth2 form username/password) | FastAPI Swagger/OAuth2 and any CLI using its form contract; documented. | Same existing active PostgreSQL account requirement. | No OAuth2 form endpoint; clients can migrate to Express JSON login after account migration. | Identify Swagger/CLI/external usage before blocking; clients must change content type and credentials contract. |
| `POST /api/auth/refresh` (legacy refresh token in JSON) | Legacy clients and FastAPI tests. Current frontend refreshes Express by cookie. | Possession of an active legacy refresh token; rotation and reuse revocation apply. | `POST /api/v2/auth/refresh` with httpOnly cookie and CSRF. | Refresh families are separate; reauthenticate through Express and migrate/link identity. Legacy refresh tokens cannot be converted. |
| `POST /api/auth/logout` (bearer plus request body) | Legacy clients; API tests. | Authenticated active user; can revoke a presented legacy refresh token or the caller's sessions. | `POST /api/v2/auth/logout` with Express cookie/CSRF or authenticated bearer/CSRF. | Client must use the issuer that owns its session; old and new session families are not jointly revoked. |
| `GET /api/auth/me` | Legacy API clients and bridge integration tests; current UI uses `/api/v2/auth/me`. | Any active legacy user, or linked Express account confirmed by online introspection. | `GET /api/v2/auth/me`. | Existing PostgreSQL rows require verified linking. An unlinked Express citizen receives `403` on protected legacy routes. |
| `GET/POST /api/auth/users` | FastAPI administrator workflows, tests and docs. | `ADMIN` only; lists/creates PostgreSQL users. | Express `GET /api/v2/admin/users`, role/status/legacy-link PATCH routes; Express registration creates MongoDB citizen accounts. | No exact Express equivalent for creating a PostgreSQL-owned user. Preserve PostgreSQL ownership and deliberately migrate provisioning/link records. |
| `GET /api/auth/security/status`, `GET /api/auth/security/lockout/{username}` | FastAPI administrative operations/tests/docs. | `ADMIN` only. | No equivalent for FastAPI/PostgreSQL security counters. | Keep on FastAPI while PostgreSQL legacy auth exists, or design an admin view before retirement. |
| Legacy JWT accepted by FastAPI domain handlers | Frontend `api` client sends its Express access token to legacy `/api` routes; legacy users/clients can still send FastAPI JWTs. | Per route family below. Express claims are introspected and require a linked PostgreSQL user; legacy tokens resolve PostgreSQL subject directly. | Express v2 operations overlap some Phase 3 domains but not every PostgreSQL-owned API. | Migrate clients route-by-route and provision links. Do not infer no external clients exist from repository search. |
| `POST /api/ingest/readings` | Sensor/IoT ingestion clients; no direct browser call identified. | Configured `X-Ingest-Key`, or legacy FastAPI bearer token for `ADMIN`/`RESPONDER`; this fallback does not use Express introspection. | No directly verified equivalent in Express. | Inventory device credentials/integrations and replace or retain the shared key path deliberately. |

Protected legacy JWT route families inspected:

- Operations (`/api/operations/...`): writes require `ADMIN` or `RESPONDER`;
  deletes require `ADMIN`; list routes are public.
- Stations/readings and zones: station/zone create and delete require `ADMIN`,
  updates and reading writes require `ADMIN` or `RESPONDER`; reads are public.
  Ingest uses the separate key/legacy-token logic above.
- Advisory/notification actions: advisory creation, notification dispatch,
  retry and delivery dispatch require `ADMIN` or `RESPONDER`; notification
  history/detail require any authenticated user. Some advisory, status and list
  routes are public; advisory acknowledge accepts optional authentication.
- Citizen reports: review requires `ADMIN` or `RESPONDER`; list and submit are
  public in the current FastAPI implementation.
- Prediction, simulation and ML prediction/history actions require any active
  user; methodology/status/model information is public. Data-source sync
  requires `ADMIN` or `RESPONDER`.

Frontend evidence: `frontend/src/hooks/useAuth.tsx` uses Express login,
registration, `/me` and logout. `frontend/src/services/api.ts` sends the Express
access token as a bearer token to FastAPI `/api` calls and refreshes through
Express. No frontend call to FastAPI `/auth/login`, `/auth/token` or
`/auth/refresh` was found. Tests, fixtures, Swagger/docs and potential external
clients remain consumers or possible consumers of the old contract. No
production access logs, client registry, or external integration inventory is
available; external use is **unknown**, not zero.

FastAPI adds deprecation headers to the four legacy issuance/session routes and
counts endpoint hits at `/api/system/legacy-auth-usage` (admin only). The
monitor is process-local, resets on restart, and does not identify clients or
count resource requests using legacy JWTs; it is insufficient evidence for
retirement by itself. `render.yaml` defines FastAPI as a separate web service
and Express as one free service resource; no gateway rule blocks the legacy auth
paths. There is no explicit Express scaling block or Redis service. The
Blueprint is not deployed, so actual runtime instance count is unknown. More
than one Express process requires shared atomic replay storage; current replay
protection is not cross-instance.

Legacy-auth cutover prerequisites (not performed): (1) obtain production
FastAPI/ingress access logs covering `/api/auth/login`, `/api/auth/token`,
`/api/auth/refresh`, `/api/auth/logout`, `/api/ingest/readings`, and protected
`/api/*` resource calls; add durable, privacy-reviewed counters that distinguish
verified token issuer and route without recording credentials or raw JWTs; (2)
obtain the API/client registry and written confirmation from each integration
owner, including IoT/device, CLI, Swagger, scheduled-job and external partner
owners; no external-client list or owner confirmation is available here; (3)
observe an agreed period covering normal use and token/session expiry; (4)
provision
or link PostgreSQL identities to Express accounts using out-of-band identity
verification, never email matching alone, and arrange password resets because
password hashes/sessions are not transferred; (5) migrate and test each client
against Express auth, linked FastAPI resource access and role mapping; (6) only
after an approved zero-use window, disable legacy token issuance/refresh at the
FastAPI route boundary and public ingress, and ensure the direct FastAPI origin
cannot bypass the ingress rule. Continue validating already-issued legacy access
tokens through their maximum expiry and a rollback window; (7) remove legacy
JWT acceptance and obsolete FastAPI auth endpoints only after separate approval
and a regression run. Existing process-local counters are inadequate for this
decision; external usage remains unknown.

This report records cross-service authentication hardening and local
verification. It does not represent a hosted production test. A previous
successful FastAPI → Express real-HTTP integration run is recorded below as a
historical result, but the FastAPI suite could not be rerun in the current
environment. The present audit therefore does not accept the cross-service
boundary for release. Legacy authentication also remains enabled pending a
dependency inventory and staged cutover.

## Classification

| Area | Classification | Evidence and limits |
|---|---|---|
| Phase 1 FastAPI/PostgreSQL platform | Implemented; current regression check blocked | Historical documents disagree (**64** vs **69** passes); current pytest process cannot start. |
| Phase 2 Express authentication, sessions, RBAC and audit | Implemented and verified locally | Current Express suite: **140 passed across 17 files**. Refresh families are hashed, rotated and replay-revoked; access tokens carry `sid`. |
| Express token introspection | Implemented; current Express verification passed | `POST /api/v2/internal/auth/introspect` requires an RS256 service assertion bound to the exact token via `ath`; Express tests include replay and capacity behavior. |
| Express-to-FastAPI bridge | Implemented; current regression verification blocked | FastAPI verifies HS256 signature, `exp`, issuer, audience and `typ`, then requires online introspection. 20 mocked bridge and 9 real cross-service passes are historical; pytest could not start in the current environment. |
| Single authentication issuer | Not complete | Frontend uses Express, but FastAPI `/api/auth` login/refresh remains reachable and legacy JWTs remain accepted. This is a staged-migration gap, not a bridge failure. |
| Phase 3 operational APIs | Implemented and verified on Express | Four-role route matrix and assignment/replica-set tests are included in the current Express suite. Station validation is mocked against FastAPI. |
| Phase 4 Socket.IO/EventEmitter | Implemented and verified locally | Socket tests remain in the Express suite. Delivery is process-local; no host adapter or replay buffer. |
| Phase 5 Gemini AI | Implemented and verified with mocks | Provider/schema/fallback/safety tests remain in the suite. No live provider call was made. |
| Phase 6 frontend integration | Implemented and verified locally | Current frontend suite: **23 passed across 10 files**; production build passed. All ten routes remain. |
| Phase 7 security and QA | Implemented and partially verified | Role matrix, secret scan, offline audit and boundary review completed. No independent penetration/load test or clean CI run. |
| Phase 8 deployment readiness | Prepared, not deployed | Render configuration remains unapplied; no hosted health, cookie/CSP/CORS or migration check. |

## Security properties reviewed

Express-side verification is current where expressly stated. FastAPI behavior
in this table is from source inspection and the historical pytest/integration
run; it was not re-executed in this audit because the Python process cannot
start. Treat those FastAPI rows as **not currently reverified**.

| Property | Result | Evidence |
|---|---|---|
| JWT signature and expiry checked | Pass | `verifyAccessToken` pins HS256, issuer, audience, `typ=access`; expired/bad-signature tests pass. |
| `sid` cryptographically bound to the session family | Pass | `sid` is signed in the access token and must match a live, unrevoked, unexpired `RefreshToken` family. |
| Introspection validates account status, current role and legacy link | Pass | Introspection re-reads the user; suspended, demoted and link-changed cases return `{active:false}`. |
| Revoked/expired families rejected | Pass | Logout and refresh-reuse revoke the family; both FastAPI and introspection reject the already-issued access token. |
| Logout revokes the family without a refresh cookie | Pass | Logout uses the access token's `sid` when the refresh cookie is absent; CSRF still required. |
| Refresh-token reuse revokes the family | Pass | Atomic rotation and reuse detection; covered in `session.test.ts`. |
| FastAPI rejects invalid service assertions | Pass | Wrong key, wrong issuer/audience, wrong `typ`, old assertion and `ath` mismatch are rejected; real Express rejects a foreign key. |
| FastAPI fails closed when introspection is unavailable | Pass | Connection failure, timeout, non-200 and malformed response return `503`; no signature-only fallback. |
| Client-supplied identity/role cannot override server data | Pass | FastAPI compares introspected `sub`, `legacySub`, `appRole`, `role`, `sid`, `jti` to the signed claims and uses server-derived roles. |
| Replay protection, assertion expiry, issuer, audience, key rotation, timeouts | Pass with limits | Assertions are single-use per Express process for 48 seconds; at 5,000 unexpired entries requests fail closed. Key ring accepts overlapping `kid`s. Cross-replica replay needs shared storage. |

## Historical cross-service integration proof

`backend/tests/test_express_integration.py` is **not mocked**. It:

1. Starts the real Express application from `server/` through
   `server/tests/integration/express-authority-harness.ts`.
2. Boots `mongodb-memory-server`, connects the real Mongoose models and creates
   real users, refresh families and access tokens.
3. Uses the real RS256 verifier in Express with a runtime-generated key pair.
4. Points FastAPI's `express_auth_introspection_url` at the live harness port.
5. Drives FastAPI's `/api/auth/me` through the real introspection HTTP call.

Cases proven: active linked session (role capped from PostgreSQL `ADMIN` to
`RESPONDER`); suspended account; changed Express role; revoked family; removed
`legacySub`; never-linked account (`403`); authority unreachable (`503`); and a
foreign service-assertion key (`503`). The in-memory role override is never
written back to PostgreSQL.

## Historical verification snapshot (2026-12-01)

The following results are historical and not the latest run. In particular,
Python was previously reported as passing 64 tests, but the latest attempt is
blocked in this Windows environment as described above and in the progress log.

Commands were run serially in this environment (Node 24.14.0, npm 11.9.0,
Python 3.13.14).

| Command | Result |
|---|---|
| `server: npm run typecheck` | Exit 0 |
| `server: npm test` | Exit 0 — **121 passed, 16 files passed** (historical) |
| `server: npm run build` | Exit 0 |
| `frontend: npm test` (`NODE_OPTIONS=--max-old-space-size=900`) | Exit 0 — **20 passed, 10 files passed** |
| `frontend: npm run build` (same `NODE_OPTIONS`) | Exit 0 — Vite production bundle generated |
| `backend: .venv\Scripts\python.exe -m pytest -q` | Exit 0 — **64 passed** (historical; not reproduced in current audit) |
| `git diff --check` | Exit 0 — only existing LF-to-CRLF conversion warnings |
| Credential/private-key pattern scan | No matches |
| `server: npm audit --offline --json` | 0 vulnerabilities (383 dependencies reported) |
| `frontend: npm audit --offline --json` | 0 vulnerabilities (358 dependencies reported) |

The offline audit uses locally cached advisory data and is not equivalent to a
fresh online advisory check. Vitest emitted existing Mongoose deprecation
warnings; they did not fail the suite. Pytest emitted `python-jose`
`datetime.utcnow()` deprecation warnings; they did not fail the suite.

## Key separation

| Purpose | Algorithm | Private material | Public/verification material |
|---|---|---|---|
| Express access token | HS256 | `JWT_ACCESS_SECRET` | Same secret shared with FastAPI as `EXPRESS_JWT_SECRET` |
| FastAPI → Express service assertion | RS256 | `EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY` (FastAPI only) | `FASTAPI_INTROSPECTION_PUBLIC_KEY` (Express only) |

- The RSA private key is not in the frontend, the Express runtime or the
  repository.
- Test key pairs are generated at runtime; no test private key is committed.
- Production startup rejects a missing, non-RSA or < 2048-bit public key.
- FastAPI requires the introspection URL and private key together, rejects
  non-HTTPS URLs outside development, and rejects malformed keys.
- Key rotation can overlap `kid` values using
  `FASTAPI_INTROSPECTION_PUBLIC_KEYS`; see [`ENVIRONMENT.md`](ENVIRONMENT.md).

## Staged legacy-auth migration

1. **Current:** frontend login/register use Express; FastAPI accepts Express
   tokens after introspection and still accepts legacy tokens; legacy
   `/api/auth` remains reachable.
2. **Next:** block FastAPI `/api/auth` login/refresh at the public gateway while
   keeping verification for existing sessions.
3. **Final:** remove legacy JWT acceptance and legacy password/token endpoints.

Until step 3, a legacy FastAPI token is a second authentication path. This is the
main remaining single-issuer gap and is explicitly not counted as complete.

## Remaining risks and blockers

1. Legacy FastAPI authentication is still enabled; execute the staged cutover
   before claiming one issuer.
2. Access tokens remain HS256 with a shared secret. Consider RS256/JWKS for the
   access tokens themselves and multi-key rotation for the service assertion.
3. Cross-replica replay protection for FastAPI service assertions needs shared
   atomic storage. The current in-memory cache is process-local and fails closed
   at capacity; a replay received by a different Express replica is not detected
   by that instance's local cache.
4. The frontend keeps the access JWT in `localStorage` for FastAPI compatibility,
   so XSS could read it. A memory-only or BFF design remains future work.
5. No hosted multi-service run, browser cookie/CORS/CSP journey, live Gemini
   call, migration rehearsal, penetration test or load test was performed.
7. Render `autoDeploy: true` entries for FastAPI/frontend should be reviewed
   before applying the Blueprint.

## Git and change handling

- Branch: `feature/floodsafe-2.0`; base `main` at `6509030`.
- All Phase 2–8 and authentication-hardening changes are uncommitted.
- No commit, push, merge, reset, revert, stash, clean, or deployment was run.
- No real credentials or private keys were added to the repository.
