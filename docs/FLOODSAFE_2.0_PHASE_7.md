# FloodSafe 2.0 — Phase 7: Security and QA

> Historical milestone. The FastAPI runtime/test block recorded below was later
> resolved; the current backend suite passes **64 tests**, including the real
> Express introspection boundary. See
> [`FINAL_ACCEPTANCE_REPORT.md`](FINAL_ACCEPTANCE_REPORT.md).

## Verification

- Express suite: **112 passed across 15 files**, including the exhaustive
  four-role operational route matrix (140 requests), replica-set assignment
  transactions, auth/RBAC/audit regression, realtime access checks, AI safety
  behavior, and CSRF CORS preflight tests.
- Express typecheck and production build passed serially with reduced Node
  compiler memory settings.
- Frontend suite: **20 passed across 10 files**; production build passed with
  `NODE_OPTIONS=--max-old-space-size=384` after an unconstrained build exhausted
  the Windows memory limit.
- Offline npm audits reported **0 vulnerabilities** for both Express and
  frontend dependency trees.
- `git diff --check` passed (Git reports existing LF-to-CRLF warnings).
- High-confidence credential-pattern scan returned no matches, excluding
  local environments, dependency folders, and build output.
- FastAPI pytest remains environment-blocked; this is not a passed regression
  suite. Evidence and attempted commands are in the progress document.

## Security review

- Express enforces JWT authentication, active-user/role reload and central
  permissions server-side. Route-level tests cover all four roles, anonymous
  requests, ownership, restricted fields, malformed IDs, and state transitions.
- Public alert and team projections are restricted; citizen incident reads
  are owner-scoped; field responders cannot alter administrative incident
  fields. Assignment and transaction/recovery behavior have route and
  replica-set coverage.
- Refresh tokens stay httpOnly; unsafe cookie requests use a double-submit
  CSRF header. Review found the Express CORS header allowlist omitted
  `X-CSRF-Token`; it is now allowed and tested for configured origins.
- Final bridge review found FastAPI used the linked PostgreSQL role without
  capping it to the signed Express app role. A field responder/citizen linked
  to a legacy admin row could inherit admin access. Express field-responder
  claims now map to legacy `VIEWER`; FastAPI validates the signed `appRole` and
  legacy-role pair and applies that role only to the in-memory request user.
  Regression tests check linked-admin restrictions, mismatched claims, and
  that PostgreSQL role data is not overwritten. **15 bridge test cases** are
  present but cannot execute in the current environment.
- Helmet is enabled on Express. Request logging redacts authorization, cookies,
  password and token fields; audit records do not store credentials. Error
  responses do not expose stack traces or database diagnostics.
- Static deployment CSP disallows arbitrary script origins and allows only
  the documented API and map tile hosts. `style-src 'unsafe-inline'` remains
  necessary for current map/chart rendering and should be revisited if inline
  styling is removed.
- Residual risk: access JWT is stored in localStorage for legacy FastAPI
  bearer compatibility. This makes XSS prevention important. No third-party
  penetration test, load/soak test, or live browser test against hosted APIs
  was performed. npm audit was run offline against locally available advisory
  data.

## Status

Express automated QA and documented source review are complete. The FastAPI
bridge least-privilege repair is implemented with regression tests, but those
tests cannot execute in the current environment. Phase 7 compatibility
verification remains blocked and is not accepted until they pass.
