# Models (Phase 2)

Implemented Mongoose models:

- `User` — normalized email, bcrypt hash (excluded from queries by default),
  four-role assignment, account status, lockout fields and optional
  `legacyUserId` link to PostgreSQL.
- `RefreshToken` — hashed opaque tokens with family id, expiry, revocation and
  replacement linkage for reuse detection.
- `AuditLog` — append-only authentication and administrative audit trail.

Phase 3 will add the operational domain models: `FloodAlert`,
`EmergencyIncident`, `ResponseTeam`, `Notification` and `AiConversation`.
PostgreSQL remains the system of record for stations, readings, zones,
predictions, simulations, shelters, units, routes, advisories and reports. See
`docs/ADR/0003-data-ownership.md`.
