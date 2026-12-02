# FloodSafe 2.0 — Phase 4: Real-time events

## Status

Phase 4 server-side real-time delivery is implemented and verified. The React
client integration is part of Phase 6; until that work is complete, clients
must connect to Socket.IO themselves and refresh REST data after reconnecting.

## Architecture

Socket.IO is attached to the same HTTP server as Express. The routes publish
resource IDs and action names to a process-local Node `EventEmitter` only after
the database change and audit operation succeed. The realtime gateway reloads
the current record and constructs a whitelist projection before emitting it.
MongoDB remains the authoritative operational store.

## Authentication and rooms

- The handshake accepts an Express access JWT in `auth.accessToken` or
  `auth.token`; tokens in query strings are not accepted.
- The gateway verifies signature, HS256 algorithm, issuer, audience, purpose
  and expiry through the Phase 2 verifier.
- The gateway reloads the account and rejects inactive users or a token role
  that no longer matches the database. Access expiry emits `auth:expired` and
  disconnects the socket.
- The server assigns `role:{role}`, `user:{id}`, `alerts:public`, and
  `teams:public`. Clients cannot choose or join role/user/public rooms.
- `incident:join` takes an ObjectId and authorizes administrator/emergency
  authority access, citizen reporter ownership, or current field-responder team
  membership. The authorization is rechecked before delivery to an incident
  room so changed membership does not retain access. `incident:leave` leaves a
  validated incident room.
- Current role and active-account status are rechecked for management and
  private user deliveries; stale role connections are disconnected.

## Events

| Event | Recipients | Payload policy |
|---|---|---|
| `alert:updated` | Authenticated users | Active, unexpired alert fields only |
| `alert:removed` | Authenticated users | Alert identifier only |
| `operations:alert` | Current administrator/emergency authority sockets | Management fields, including issuer and PostgreSQL station reference |
| `operations:incident` | Current administrator/emergency authority sockets | Incident projection without reporter/team IDs |
| `incident:updated` | Active reporter, current team members and currently authorized incident-room members | Incident projection without reporter/team IDs |
| `team:availability` | Authenticated users | Team identity, region and availability; no members or assignment |
| `operations:team` | Current administrator/emergency authority sockets | Same safe team projection |
| `auth:expired` | Expiring socket | `{code: "TOKEN_EXPIRED"}` |

Events do not include tokens, passwords, CSRF values, or service credentials.
They are live-only and are not persisted or replayed. Clients must refresh the
access token and reconnect after `auth:expired`, then reload REST snapshots to
cover missed events.

## Tests and verification

- Socket integration suite: **8 passed**. It exercises missing-token denial,
  role/user room assignment, incident owner/other-user/admin room authorization,
  public versus management alert projection, reporter versus unrelated-citizen
  incident delivery, safe team projection, role revocation, and expiry/reconnect.
- Complete Express suite after Phase 4: **97 passed across 13 files**.
- Typecheck and Express production build passed separately with constrained
  TypeScript Go runtime memory settings.
- Phase 3’s replica-set transaction and operational tests remain in the full
  Express suite.

## Limitations

- EventEmitter and Socket.IO are process-local. Multiple Express instances need
  a shared Socket.IO adapter and event transport before horizontal scaling.
- There is no replay buffer; reconnecting clients must refetch REST snapshots.
- The frontend has not yet integrated a socket client (Phase 6).
- FastAPI pytest remains environment-blocked because the project virtual
  environment points to an inaccessible Windows Store Python executable; this
  is recorded separately in `docs/FLOODSAFE_2.0_PROGRESS.md`.

## Run

From `server/`, install dependencies and use `npm run dev` or `npm start` after
`npm run build`. Configure the same strong `JWT_ACCESS_SECRET`, issuer and
audience used by Express auth, and set `CORS_ORIGINS` to the allowed frontend
origins. The socket connects to the Express origin (default port 4000).
