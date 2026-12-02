# ADR 0003 — Data ownership between MongoDB and PostgreSQL

- **Status:** Accepted
- **Date:** 2026-11-29
- **Decision owner:** Project author

## Context

FloodSafe 1.x stores 19 relational tables in PostgreSQL. The 2.0 proposal lists
ten MongoDB collections, some of which overlap with existing tables. Copying
every row into both stores would create drift, conflicting updates and unclear
audit trails.

## Decision

Assign one system of record per domain and use stable references across stores.

| Domain | System of record | Notes |
|---|---|---|
| Users, refresh tokens, roles | MongoDB | New 2.0 identity; legacy PostgreSQL users are a compatibility mirror |
| Flood alerts / alert lifecycle | MongoDB | References advisory/zone by stable code |
| 2.0 emergency incidents / command | MongoDB | References legacy incident by `legacyIncidentId` |
| Response teams | MongoDB | References `responseUnitCode` |
| Realtime notifications | MongoDB | Legacy delivery audit remains in PostgreSQL |
| Audit logs | MongoDB | New append-only operational audit |
| AI conversations / prompts | MongoDB | New AI traceability |
| Stations, sensor readings, rainfall | PostgreSQL | High-volume/geospatial legacy data |
| Flood zones, predictions, simulations | PostgreSQL | PostGIS and ML history |
| Shelters, response units, routes, legacy incidents | PostgreSQL | Existing pages remain on FastAPI |
| Advisories, citizen reports | PostgreSQL | Existing pages remain on FastAPI |
| Notification delivery audit | PostgreSQL | Existing sandbox audit remains |

## Rules

1. **No dual-write.** A field has one writer. Other stores hold references or
   read-only projections.
2. **Stable references.** Use codes and legacy ids, not embedded copies of
   mutable records.
3. **Projection collections are read-only.** If the rubric requires Mongoose
   models for stations/readings/predictions, they are one-way projections from
   FastAPI and are documented as such.
4. **Migration is explicit.** Moving a legacy domain to MongoDB requires a
   separate approved phase and a reversible migration plan.

## Consequences

- Lower risk of data drift.
- Clearer audits and ownership.
- Some cross-store joins happen in the Express service rather than SQL.
- The 2.0 API must expose which store owns each resource.
