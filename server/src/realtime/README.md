# Real-time gateway

`gateway.ts` attaches the JWT-authenticated Socket.IO server to the existing
Express HTTP listener. `events.ts` is the process-local EventEmitter interface
used by operational routes after successful writes. The gateway reloads
persisted resources and emits only approved projections to authorized rooms.

The complete protocol, authorization rules, test results and scale limitations
are documented in `docs/FLOODSAFE_2.0_PHASE_4.md`.
