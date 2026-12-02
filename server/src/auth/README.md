# Authentication module (Phase 2)

This directory contains the Express authentication authority:

- `permissions.ts` — four-role permission matrix (single source of truth)
- `password.ts` — bcrypt hashing, verification and timing equalisation
- `tokens.ts` — 15-minute HS256 access tokens, opaque refresh tokens, CSRF tokens
- `cookies.ts` — httpOnly refresh cookie, double-submit CSRF cookie and checks
- `context.ts` — typed access to the authenticated request context

Endpoints live in `src/routes/auth.routes.ts`; business logic lives in
`src/services/auth.service.ts` and `src/services/session.service.ts`.

The access token is the bridge to FastAPI. It carries `sub` (MongoDB id),
`legacySub` (PostgreSQL id when linked), `appRole`, the legacy-compatible
`role`, `permissions`, `iss`, `aud`, `jti`, `iat` and `exp`. See
`docs/ADR/0002-express-auth-authority.md`.
