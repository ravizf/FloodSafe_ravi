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

Phase 2 may use HS256 with `iss`/`aud` for local simplicity. Production
hardening should move to RS256 with a public key/JWKS consumed by FastAPI.

## Consequences

- One login path and one refresh-token policy.
- FastAPI auth endpoints must be blocked at the public gateway and later
  removed from public routing.
- Legacy PostgreSQL users remain as a compatibility mirror, not as an
  independent authentication system.
- Contract tests must cover Express login → FastAPI legacy write.

## Not implemented in Phase 1

Phase 1 contains no authentication code. The existing FastAPI login remains the
only working login path until Phase 2 is approved.
