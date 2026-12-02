# ADR 0002 — Express as the single authentication issuer

- **Status:** Accepted for Phase 2
- **Date:** 2026-11-29
- **Decision owner:** Project author

## Context

FloodSafe 1.x already issues HS256 JWTs from FastAPI and rotates refresh tokens.
The capstone requires JWT access/refresh tokens, bcrypt and centralized RBAC in
the Node.js/Express backend. Running two independent login systems would create
split-brain sessions and duplicate security logic.

## Decision

Express becomes the **single authentication issuer** in Phase 2:

- Express owns users, bcrypt hashes, refresh-token families, role assignments
  and audit logs.
- Express issues short-lived access tokens and rotating refresh tokens.
- FastAPI stops being a public login authority. It verifies Express-issued
  tokens for legacy routes.
- The Express gateway proxies legacy `/api/*` calls to FastAPI with the same
  bearer token, preserving defence in depth.
- New citizen accounts have no legacy PostgreSQL user row and cannot call
  legacy write endpoints.

## Token bridge

The access token will carry:

- `sub` — MongoDB user id
- `legacySub` — PostgreSQL user id for legacy accounts, when present
- `role` — legacy role for FastAPI compatibility
- `appRole` — one of the four 2.0 roles
- `permissions` — effective permission list
- `iss`, `aud`, `jti`, `iat`, `exp`

Phase 2 uses HS256 with `iss`/`aud` for the access token itself. The FastAPI
bridge additionally uses a separate RS256 service assertion to call a protected
Express introspection endpoint, so accepting a bridged token requires both a
valid access-token signature and a live session check. Moving the access tokens
themselves to RS256/JWKS remains future hardening.

### Implementation status at final audit (2026-12-01)

The target architecture is partially realized. Express is the frontend's issuer
and FastAPI now introspects every Express token against Express, so logout,
suspension, demotion and refresh-family reuse take effect on the legacy API
immediately. Legacy FastAPI login/token routes remain available and legacy
tokens are still accepted, so Express is not yet the only issuer. See
[`FINAL_ACCEPTANCE_REPORT.md`](../FINAL_ACCEPTANCE_REPORT.md) for verification
and release blockers.

## Consequences

- One login path and one refresh-token policy.
- FastAPI auth endpoints must be blocked at the public gateway and later
  removed from public routing.
- Legacy PostgreSQL users remain as a compatibility mirror, not as an
  independent authentication system.
- Contract tests must cover Express login → FastAPI legacy write.

## Not implemented in Phase 1

Phase 1 contains no authentication code. The existing FastAPI login remained the
only working login path until Phase 2 was approved.

## Phase 2 implementation status

Phase 2 implements the decision as described:

- `server/src/models/User.ts`, `RefreshToken.ts` and `AuditLog.ts` own identity,
  sessions and audit records in MongoDB.
- `server/src/auth/` implements the permission matrix, bcrypt hashing, HS256
  access tokens, opaque refresh tokens, cookies and CSRF.
- `server/src/services/` implements registration, login, rotation, logout,
  revocation, user administration and audit writes.
- `server/src/middleware/{authenticate,authorize}.ts` enforce authentication and
  the permission matrix against the current database role.
- `backend/app/core/security.py::decode_express_access_token` and
  `backend/app/core/dependencies.py` verify Express tokens and resolve the
  PostgreSQL user by `legacySub`.
- `backend/tests/test_express_bridge.py` and `server/tests/bridge.test.ts` cover
  the contract in both directions.

Deviations from the original sketch:

- Refresh tokens are opaque random values (not JWTs) hashed with SHA-256, matching
  the legacy design and avoiding a second JWT format.
- The least-privilege role mapping is `ADMINISTRATOR`→`ADMIN`,
  `EMERGENCY_AUTHORITY`→`RESPONDER`, `FIELD_RESPONDER`→`VIEWER`, and
  `REGISTERED_CITIZEN`→`VIEWER`.
- FastAPI validates the signed Express `appRole`/legacy-role pair and applies
  the mapped role only to the in-memory request user. A linked PostgreSQL
  admin row cannot widen a field responder/citizen token and the mapped role is
  never persisted to PostgreSQL.
- Direct FastAPI legacy login still exists for backwards compatibility. The
  frontend now uses Express as its issuer; disabling the legacy issuer remains
  gated on FastAPI bridge regression tests running successfully.
