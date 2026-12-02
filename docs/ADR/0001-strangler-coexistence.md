# ADR 0001 — Strangler-style coexistence for FloodSafe 2.0

- **Status:** Accepted
- **Date:** 2026-11-29
- **Decision owner:** Project author

## Context

FloodSafe 1.x is a working React + FastAPI + PostgreSQL application with ten
tested routes, a real ML pipeline and an optional PostGIS layer. The capstone
requires a Node.js/Express backend, MongoDB/Mongoose, JWT/RBAC, Socket.IO,
EventEmitter and Gemini. A full rewrite would put the working demonstration at
risk and would discard validated ML, spatial and operational work.

## Decision

Adopt a strangler-style coexistence architecture:

- Keep the React frontend and the existing FastAPI/PostgreSQL system.
- Add a new Node.js/Express + TypeScript service as the 2.0 API gateway and
  operational domain service.
- Add MongoDB/Mongoose for new 2.0 domain modules.
- Keep FastAPI as the internal legacy, ML and spatial service.
- Migrate or proxy capabilities incrementally, behind tests and feature flags.

## Consequences

### Positive

- All ten existing routes remain available throughout the upgrade.
- The ML and PostGIS work is preserved.
- The syllabus is satisfied with real Express, Mongoose, Socket.IO, event and
  AI implementations.
- Each phase leaves a runnable application.

### Negative

- Two runtimes and two databases must be operated.
- Authentication and data ownership need explicit boundaries.
- The legacy proxy adds a network hop for old endpoints.

## Alternatives considered

1. **Full migration to MongoDB** — rejected: high risk, breaks relational
   integrity and PostGIS/ML history, 2–3× the effort.
2. **Express over PostgreSQL only** — rejected: does not satisfy the MongoDB /
   Mongoose requirement.
3. **Rewrite the frontend** — rejected: unnecessary and risks the working UI.

## Guardrails

- One writer per data domain; no dual-write.
- One authentication issuer; FastAPI verifies tokens instead of issuing them
  publicly.
- Every phase must keep the ten existing routes working.
- No phase is merged without tests and documentation.
