# Models (Phase 3)

This directory is reserved for the Mongoose models introduced in Phase 3:

- `User` and `RefreshToken`
- `FloodAlert`
- `EmergencyIncident`
- `ResponseTeam`
- `Notification`
- `AuditLog`
- `AiConversation`

Phase 1 deliberately contains no models. The data-ownership matrix is recorded
in `docs/ADR/0003-data-ownership.md`; legacy stations, readings, zones,
predictions and operations remain in PostgreSQL until a later migration is
approved.
