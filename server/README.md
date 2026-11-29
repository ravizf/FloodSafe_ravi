# FloodSafe 2.0 API Gateway (Phase 1)

This directory contains the **Phase 1 foundation** of the FloodSafe 2.0 Node.js
service. It is an additive service: the existing FastAPI API and React frontend
continue to run unchanged.

## What Phase 1 implements

- Node.js + Express 5 + TypeScript application
- MVC-oriented folder structure
- Environment validation with Zod
- MongoDB connection through Mongoose
- Liveness, health and readiness endpoints
- Consistent JSON error envelopes and request IDs
- Helmet, CORS, compression and baseline rate limiting
- Structured logging with Pino
- Graceful shutdown
- Automated tests with Vitest, Supertest and `mongodb-memory-server`

## What Phase 1 deliberately does not implement

- authentication, JWT issuance or refresh tokens
- RBAC or user models
- Mongoose domain models or CRUD routes
- Socket.IO or EventEmitter
- Gemini or any AI provider
- the legacy FastAPI proxy
- frontend changes

These are reported as unavailable by `GET /api/v2/system/info`.

## Requirements

- Node.js **20.19+** (verified on Node 24.14.0)
- npm **10+** (verified on npm 11.9.0)
- MongoDB **7/8** locally, or a MongoDB Atlas connection string
- Existing FloodSafe 1.x services are **not required** to run this service in
  Phase 1.

## Local setup

```powershell
cd C:\me\code\floodsafe3\server

# First time only
Copy-Item .env.example .env
npm install

# Start the local MongoDB Windows service (PowerShell as Administrator)
Start-Service MongoDB

# Development server with watch mode
npm run dev
```

The API listens on <http://localhost:4000> by default.

If the MongoDB service is not available, start `mongod` manually with a local
data directory, or set `MONGODB_URI` to a MongoDB Atlas connection string.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start with `tsx watch` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm run typecheck` | Type-check source and tests |
| `npm test` | Run the Vitest suite |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with V8 coverage |

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/` | Service description and links |
| `GET` | `/api/v2/health` | API + MongoDB summary; `200` with `degraded` if MongoDB is down |
| `GET` | `/api/v2/health/live` | Liveness; always `200` while the process is alive |
| `GET` | `/api/v2/health/ready` | Readiness; `200` when MongoDB is up, `503` otherwise |
| `GET` | `/api/v2/system/info` | Phase and capability report |

### Health semantics

- **Liveness** answers “is the process running?”
- **Health** answers “what is the current dependency state?” and remains `200`
  with `status: "degraded"` when MongoDB is down.
- **Readiness** answers “can this instance serve traffic?” and returns `503`
  when MongoDB is not connected.

### Error envelope

All errors use:

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found: GET /api/v2/missing",
    "requestId": "4d3f...",
    "details": {}
  }
}
```

`details` is included only when the error carries structured context. Unknown
server errors never expose stack traces or database messages.

## Environment variables

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `PORT` | `4000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `API_PREFIX` | `/api/v2` | Versioned API prefix |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/floodsafe_v2` | Local or Atlas URI |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | `5000` | Fail-fast connection timeout |
| `CORS_ORIGINS` | local Vite origins | Comma-separated; wildcards rejected |
| `LOG_LEVEL` | `info` | Pino level |
| `TRUST_PROXY` | `false` | `true`, `false`, or hop count |
| `RATE_LIMIT_ENABLED` | `true` | Baseline request limiting |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Window length |
| `RATE_LIMIT_MAX` | `300` | Requests per window |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Forced shutdown deadline |
| `SERVICE_NAME` | `floodsafe-api-v2` | Reported in health/system responses |
| `SERVICE_VERSION` | `2.0.0-phase1` | Reported in health/system responses |

Never commit `server/.env`. Only `.env.example` is tracked.

## Folder structure

```text
server/
+-- src/
|   +-- app.ts                 # Express application factory
|   +-- server.ts              # Process entry point, Mongo connect, shutdown
|   +-- config/
|   |   +-- env.ts             # Zod environment validation
|   |   +-- database.ts        # Mongoose connection and status
|   +-- controllers/           # HTTP request/response translation
|   +-- routes/                # Versioned route composition
|   +-- services/              # Health/readiness report builders
|   +-- middleware/            # CORS, rate limit, request ID, errors, logging
|   +-- models/                # Phase 3 Mongoose models (placeholder)
|   +-- realtime/              # Phase 4 Socket.IO/EventEmitter (placeholder)
|   +-- ai/                    # Phase 5 Gemini integration (placeholder)
|   +-- types/                 # Express type augmentation
|   +-- utils/                 # Logger, errors, async wrapper
+-- tests/                     # Vitest + Supertest tests
+-- .env.example
+-- package.json
+-- tsconfig.json
+-- tsconfig.test.json
+-- vitest.config.mts
```

## Testing

```powershell
cd C:\me\code\floodsafe3\server
npm run typecheck
npm test
npm run build
```

The MongoDB test uses `mongodb-memory-server`. `tests/setup.ts` reuses an
installed `mongod` binary when one is found (Windows MongoDB 9.0/8.0/7.0,
`/usr/bin/mongod` or `/usr/local/bin/mongod`), which keeps local runs fast. If no
binary is found, the package downloads one into the local cache on first run.

## Security notes

- No secrets are committed; `server/.env` is ignored.
- CORS origins are explicit; wildcard origins are rejected.
- Security headers are provided by Helmet.
- Request bodies are limited to 1 MB.
- Authorization, cookies and CSRF protection are **not** implemented yet and
  must be added with the Phase 2 auth work.
- The Phase 1 rate limiter is in-process and is not a distributed limiter.

## Next phases

- **Phase 2:** Express auth authority, JWT access/refresh rotation, bcrypt,
  four-role RBAC, audit logging and the FastAPI token bridge.
- **Phase 3:** Mongoose domain models and CRUD for alerts, incidents, teams,
  notifications and audit logs.
- **Phase 4:** EventEmitter + Socket.IO realtime gateway.
- **Phase 5:** Gemini AI with mock mode and human approval.
- **Phase 6:** frontend integration and legacy cutover.
- **Phase 7:** full documentation, CI and deployment.
