# FloodSafe Security Notes

This document records the security controls that are actually implemented and
separates them from planned Phase 2+ work.

## 1. Implemented in FloodSafe 1.x

- bcrypt password hashing with 12 rounds.
- HS256 JWT access tokens.
- SHA-256-hashed refresh tokens with rotation, token families and replay
  revocation.
- Login lockout after repeated failures.
- In-process sliding-window rate limiting.
- Explicit CORS origins, methods and headers.
- Security headers: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Cache-Control: no-store`.
- Interactive API docs disabled in production.
- Generic error responses; stack traces and SQL stay in server logs.
- Pydantic validation for create and update payloads.
- Database check constraints mirroring API validation.
- IoT ingestion authentication and idempotency receipts.
- Sandbox-first notification delivery with explicit live-send opt-in and
  recipient allowlisting.
- Secrets read from environment variables; placeholder secrets rejected outside
  development.

## 2. Implemented in Phase 1 (Express foundation)

- Zod-validated environment configuration.
- Wildcard CORS origins rejected.
- Plain-HTTP non-localhost origins rejected in production.
- Helmet security headers.
- 1 MB JSON/urlencoded body limit.
- Request IDs on every response.
- Structured Pino logging with authorization, cookie and token redaction.
- Consistent error envelope that does not leak stack traces or database details.
- Baseline in-process rate limiting.
- Graceful shutdown.
- No secrets committed; `server/.env` is ignored.

## 3. Not implemented yet

- Express authentication or JWT issuance.
- Four-role RBAC and centralized permission matrix.
- Refresh-token storage in MongoDB.
- Audit-log collection.
- httpOnly refresh cookies and CSRF protection.
- Socket.IO handshake authentication.
- Gemini API key handling and AI guardrails.
- Distributed rate limiting.
- MFA, email verification or password reset.
- Legacy FastAPI token bridge.
- Full security headers/CSP review for the frontend.

These are Phase 2+ work and must not be described as complete.

## 4. Secrets policy

- Never commit `server/.env`, `backend/.env` or `frontend/.env`.
- Only `.env.example` files are tracked, with placeholders.
- `GEMINI_API_KEY`, JWT signing keys, MongoDB Atlas credentials and SMTP/Twilio
  credentials must be supplied through the deployment environment.
- Rotate any secret that is accidentally exposed.
- Do not place real credentials in Docker Compose defaults, README examples or
  test fixtures.

## 5. Threat model summary

| Threat | Current mitigation | Phase 2+ action |
|---|---|---|
| Credential stuffing | Lockout + in-process limiter | Shared rate limiter, audit alerts |
| Token theft via XSS | Short-lived tokens planned | httpOnly refresh cookie, CSP, access token in memory |
| Refresh-token replay | Hash + rotation + family revocation | Same in Express, with audit log |
| Privilege escalation | Route-level role checks | Central permission matrix + tests |
| CORS abuse | Explicit origins | Environment-specific origin review |
| SQL/NoSQL injection | Pydantic/SQLAlchemy, Mongoose validation planned | Mongoose sanitisation + query tests |
| Prompt injection | Not applicable yet | Gemini guardrails, human approval, output filtering |
| Secret leakage | `.env` ignored, redacted logs | Secret scanning in CI |
| Audit gaps | Partial provenance fields | Append-only `auditLogs` collection |

## 6. Phase 2 security acceptance criteria

- One auth issuer; FastAPI public auth disabled at the gateway.
- Access token ≤ 15 minutes; refresh token rotation and reuse detection.
- Four roles enforced by a central permission matrix.
- bcrypt cost consistent with the legacy implementation.
- Audit entries for login, logout, role changes and destructive actions.
- Tests for every role/permission pair and for refresh replay.
- No secrets in code, tests, logs or documentation.
