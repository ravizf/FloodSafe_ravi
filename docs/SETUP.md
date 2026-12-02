# FloodSafe Setup Guide

This guide covers both the existing FloodSafe 1.x stack and the FloodSafe 2.0
Express service. For the full legacy walkthrough, see the root `README.md`.

## 1. Prerequisites

| Tool | Version used |
|---|---|
| Node.js | 24.14.0 (minimum 20.19) |
| npm | 11.9.0 |
| Python | 3.13.14 |
| PostgreSQL | 16.14 |
| MongoDB | 7/8/9 local service or Atlas |
| Git | current |
| Docker | optional; not required |

## 2. Existing FloodSafe 1.x

```powershell
cd C:\me\code\floodsafe3

# PostgreSQL must be running on localhost:5432
# Create the database once:
psql -U postgres -c "CREATE DATABASE floodsafe;"

cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item ..\.env.example .env }
python -m alembic upgrade head
python -m app.database.seed
uvicorn app.main:app --reload --port 8000
```

In a second terminal:

```powershell
cd C:\me\code\floodsafe3\frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The legacy API remains at
<http://localhost:8000/api>.

## 3. FloodSafe 2.0 Express service

### 3.1 Start MongoDB

The development machine has a MongoDB Windows service:

```powershell
# Administrator PowerShell
Start-Service MongoDB
Get-Service MongoDB
```

If the service is unavailable, run `mongod` manually with a local data directory,
or use a MongoDB Atlas connection string in `server/.env`.

### 3.2 Configure and run

```powershell
cd C:\me\code\floodsafe3\server
Copy-Item .env.example .env
npm install
npm run dev
```

The gateway listens on <http://localhost:4000>.

Verify:

```powershell
Invoke-RestMethod http://localhost:4000/api/v2/health
Invoke-RestMethod http://localhost:4000/api/v2/health/ready
Invoke-RestMethod http://localhost:4000/api/v2/system/info
```

### 3.3 Environment

Copy `server/.env.example` to `server/.env`. At minimum set:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/floodsafe_v2
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173
```

Phase 2 also requires a signing secret. Generate one and paste it in:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

```dotenv
JWT_ACCESS_SECRET=<paste the generated value>
JWT_ISSUER=floodsafe-express
JWT_AUDIENCE=floodsafe-api
```

The API refuses to start with a missing, short (< 32 characters) or placeholder
secret. The same value must be set as `EXPRESS_JWT_SECRET` in `backend/.env` to
enable the FastAPI bridge.

Never commit `server/.env`.

### 3.4 Bootstrap an administrator

```powershell
cd C:\me\code\floodsafe3\server
$env:ADMIN_EMAIL='admin@floodsafe.local'
$env:ADMIN_PASSWORD='<strong password with a letter and a number>'
npm run seed:admin
```

The script creates the account or promotes an existing one without changing its
password. Public registration only ever creates `REGISTERED_CITIZEN`.

### 3.5 Enable the FastAPI bridge

The bridge has two independent credentials:

1. The HS256 access-token secret, shared for signature verification.
2. An RS256 key pair used by FastAPI to authenticate its introspection calls to
   Express. The private key stays in FastAPI; Express holds only the public key.

Generate the key pair (see [`ENVIRONMENT.md`](ENVIRONMENT.md#4-generating-and-rotating-keys)), then set:

```dotenv
# backend/.env
EXPRESS_JWT_SECRET=<same value as JWT_ACCESS_SECRET>
EXPRESS_JWT_ISSUER=floodsafe-express
EXPRESS_JWT_AUDIENCE=floodsafe-api
EXPRESS_AUTH_INTROSPECTION_URL=http://127.0.0.1:4000/api/v2/internal/auth/introspect
EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY="<PEM-encoded RSA private key>"
EXPRESS_AUTH_INTROSPECTION_ISSUER=floodsafe-fastapi
EXPRESS_AUTH_INTROSPECTION_AUDIENCE=floodsafe-express-introspection
EXPRESS_AUTH_INTROSPECTION_TIMEOUT_SECONDS=3.0
```

```dotenv
# server/.env
FASTAPI_INTROSPECTION_PUBLIC_KEY="<PEM-encoded RSA public key>"
FASTAPI_INTROSPECTION_ISSUER=floodsafe-fastapi
FASTAPI_INTROSPECTION_AUDIENCE=floodsafe-express-introspection
```

Restart both services. Express-issued tokens are now accepted for legacy routes
when the Express account has a linked `legacySub` **and** introspection confirms
an active session. FastAPI fails closed with `503` when Express is unreachable.
Legacy FastAPI tokens keep working during the staged migration.

Outside development the public key is mandatory, must be RSA and at least 2048
bits, and the introspection URL must use HTTPS. `EXPRESS_AUTH_INTROSPECTION_URL`
and `EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY` must be configured together.

## 4. Running the whole stack

| Service | Command | URL |
|---|---|---|
| FastAPI legacy | `uvicorn app.main:app --reload --port 8000` from `backend/` | `http://localhost:8000/api` |
| React frontend | `npm run dev` from `frontend/` | `http://localhost:5173` |
| Express 2.0 gateway | `npm run dev` from `server/` | `http://localhost:4000/api/v2` |
| MongoDB | `Start-Service MongoDB` | `mongodb://127.0.0.1:27017` |
| PostgreSQL | Windows service `postgresql-x64-16` | `localhost:5432` |

Phase 2 does not proxy `/api` through Express. The frontend still calls FastAPI
directly until the Phase 6 cutover, but both services accept Express-issued
tokens when the bridge is configured.

## 5. Tests

```powershell
# Existing backend
cd backend
$env:OPENBLAS_NUM_THREADS='1'; $env:OMP_NUM_THREADS='1'
.\.venv\Scripts\python.exe -m pytest -q

# Existing frontend
cd ..\frontend
$env:NODE_OPTIONS='--max-old-space-size=900'
npm test
npm run build

# New Express service
cd ..\server
npm run typecheck
npm test
npm run build
```

See `docs/TESTING.md` for the full matrix.

## 6. Troubleshooting

**`MongooseServerSelectionError` or connection timeout**  
Start the MongoDB service or correct `MONGODB_URI`. The server fails fast on
startup when MongoDB is unreachable.

**CORS error in the browser**  
Add the exact browser origin to `CORS_ORIGINS`. Wildcards are rejected.

**Port 4000 already in use**  
Change `PORT` in `server/.env`.

**`mongodb-memory-server` download fails**  
The first test run downloads a MongoDB binary. Retry with network access, or run
the integration test against a local MongoDB by changing the test URI.

**PostGIS is blocked by Windows Smart App Control**  
The legacy API reports `geojson-fallback`; this is expected and does not break
the map. See the root README troubleshooting section.
# Phase 3 Express configuration

Set `FASTAPI_BASE_URL` in `server/.env` to the FastAPI origin, for example
`http://127.0.0.1:8000`. Express calls only its public station detail endpoint
for alert-reference validation; no service credential is sent. Start MongoDB
and FastAPI before creating station-linked alerts.

The Vite development server proxies legacy `/api/*` requests to FastAPI on
port 8000, `/api/v2/*` requests to Express on port 4000, and `/socket.io` to
Express with WebSocket forwarding. Keep the `/api/v2` rule before the broader
`/api` rule. For separate origins, set `VITE_SOCKET_URL` to the Express
origin, add the browser origin to Express `CORS_ORIGINS`, and configure secure
cookie SameSite/domain values for deployment. Never put `GEMINI_API_KEY` in a
`VITE_*` variable.
