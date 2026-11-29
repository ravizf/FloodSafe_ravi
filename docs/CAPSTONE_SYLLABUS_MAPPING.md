# Capstone Syllabus Mapping

This mapping distinguishes **implemented**, **Phase 1 foundation** and
**planned** work. It must be updated at the end of every phase.

| Syllabus concept | Current status | Evidence | Phase |
|---|---|---|---|
| Node.js backend runtime | Implemented foundation | `server/package.json`, `server/src/server.ts` | 1 |
| Express application | Implemented foundation | `server/src/app.ts` | 1 |
| MVC structure | Implemented foundation | `server/src/{controllers,routes,services,models}` | 1 |
| REST API | Implemented legacy + v2 health | `backend/app/api/`, `server/src/routes/` | 1 |
| Environment configuration | Implemented | `server/src/config/env.ts` | 1 |
| MongoDB connection | Implemented | `server/src/config/database.ts` | 1 |
| Mongoose models | Planned | `server/src/models/README.md` | 3 |
| MongoDB CRUD | Planned | — | 3 |
| JWT access tokens | Implemented in FastAPI; planned in Express | `backend/app/core/security.py` | 2 |
| Refresh-token rotation | Implemented in FastAPI; planned in Express | `backend/app/services/auth_security.py` | 2 |
| bcrypt | Implemented in FastAPI; planned in Express | `backend/app/core/security.py` | 2 |
| Central RBAC | Partial: 3 roles, route-level | `backend/app/api/*.py` | 2 |
| Four-role model | Planned | — | 2 |
| Audit logging | Planned | — | 2 |
| Socket.IO / WebSockets | Planned | `server/src/realtime/README.md` | 4 |
| EventEmitter | Planned | `server/src/realtime/README.md` | 4 |
| Gemini API | Planned | `server/src/ai/README.md` | 5 |
| AI guardrails / human approval | Planned | — | 5 |
| Legacy proxy | Planned | — | 6 |
| Frontend integration | Existing 10 routes preserved | `frontend/src/App.tsx` | 6 |
| Python ML integration | Implemented | `backend/app/services/ml_registry.py`, `backend/ml/` | existing |
| PostgreSQL / PostGIS | Implemented | `backend/app/models/`, `backend/migrations/` | existing |
| Automated tests | Implemented legacy + Phase 1 | `backend/tests/`, `frontend/src/test/`, `server/tests/` | 1 |
| API documentation | Existing + Phase 1 service README | `docs/API.md`, `server/README.md` | 1 |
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
- [ ] Authentication, CRUD, Socket.IO, Gemini (later phases)

## How to use this document

For the capstone report, cite the evidence path for each implemented concept and
mark planned concepts clearly. Do not claim a planned feature is complete.
