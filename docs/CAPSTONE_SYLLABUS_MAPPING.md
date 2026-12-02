# Capstone Syllabus Mapping

This mapping distinguishes **implemented**, **Phase 2 authentication** and
**planned** work. It must be updated at the end of every phase.

| Syllabus concept | Current status | Evidence | Phase |
|---|---|---|---|
| Node.js backend runtime | Implemented | `server/package.json`, `server/src/server.ts` | 1 |
| Express application | Implemented | `server/src/app.ts` | 1 |
| MVC structure | Implemented | `server/src/{controllers,routes,services,models}` | 1 |
| REST API | Implemented legacy + v2 platform/auth/admin | `backend/app/api/`, `server/src/routes/` | 2 |
| Environment configuration | Implemented | `server/src/config/env.ts` | 1 |
| MongoDB connection | Implemented | `server/src/config/database.ts` | 1 |
| Mongoose models | Implemented for User/RefreshToken/AuditLog | `server/src/models/` | 2 |
| MongoDB CRUD | Partial: auth/admin/user/audit only | `server/src/services/` | 2 |
| JWT access tokens | Implemented in Express (15 min) | `server/src/auth/tokens.ts` | 2 |
| Refresh-token rotation | Implemented in Express with families and reuse detection | `server/src/services/session.service.ts` | 2 |
| bcrypt | Implemented in both backends | `server/src/auth/password.ts`, `backend/app/core/security.py` | 2 |
| Central RBAC | Implemented four-role matrix | `server/src/auth/permissions.ts`, `server/src/middleware/authorize.ts` | 2 |
| Four-role model | Implemented | `ADMINISTRATOR`, `EMERGENCY_AUTHORITY`, `FIELD_RESPONDER`, `REGISTERED_CITIZEN` | 2 |
| Audit logging | Implemented append-only `auditLogs` | `server/src/models/AuditLog.ts`, `server/src/services/audit.service.ts` | 2 |
| Secure cookies / CSRF | Implemented double-submit | `server/src/auth/cookies.ts` | 2 |
| FastAPI token bridge | Implemented and tested | `backend/app/core/dependencies.py`, `backend/tests/test_express_bridge.py` | 2 |
| Socket.IO / WebSockets | Planned | `server/src/realtime/README.md` | 4 |
| EventEmitter | Planned | `server/src/realtime/README.md` | 4 |
| Gemini API | Planned | `server/src/ai/README.md` | 5 |
| AI guardrails / human approval | Planned | — | 5 |
| Legacy proxy | Planned | — | 6 |
| Frontend integration | Existing 10 routes preserved | `frontend/src/App.tsx` | 6 |
| Python ML integration | Implemented | `backend/app/services/ml_registry.py`, `backend/ml/` | existing |
| PostgreSQL / PostGIS | Implemented | `backend/app/models/`, `backend/migrations/` | existing |
| Automated tests | Implemented legacy + Express Phase 2 + bridge | `backend/tests/`, `frontend/src/test/`, `server/tests/` | 2 |
| API documentation | Existing + Phase 2 endpoints and matrix | `docs/API.md`, `server/README.md` | 2 |
| Deployment preparation | Existing Render Blueprint; 2.0 planned | `render.yaml`, `docs/DEPLOYMENT.md` | 7 |

## Phase 1 acceptance

- [x] Express + TypeScript foundation
- [x] MVC folder structure
- [x] MongoDB connection and status
- [x] Environment validation
- [x] Health, liveness and readiness endpoints
- [x] Consistent error handling
- [x] Automated tests
- [x] Documentation

## Phase 2 acceptance

- [x] Express-issued JWT access and rotating refresh tokens
- [x] bcrypt password hashing with timing equalisation
- [x] Four-role central permission matrix enforced server-side
- [x] httpOnly refresh cookie and double-submit CSRF
- [x] Audit logging for auth and admin actions
- [x] FastAPI accepts Express tokens for linked legacy users
- [x] Legacy FastAPI tokens keep working
- [x] Automated tests for every role and for refresh replay
- [x] Documentation and environment templates

## How to use this document

For the capstone report, cite the evidence path for each implemented concept and
mark planned concepts clearly. Do not claim a planned feature is complete.
