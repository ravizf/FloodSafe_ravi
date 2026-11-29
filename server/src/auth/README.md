# Auth (Phase 2)

This directory is reserved for the Express authentication authority:

- JWT access tokens and refresh-token rotation
- bcrypt password hashing
- centralized four-role RBAC
- audit logging
- the FastAPI token-verification bridge

Phase 1 deliberately contains no authentication code. The existing FastAPI
authentication remains the only working login path until Phase 2 is approved.
