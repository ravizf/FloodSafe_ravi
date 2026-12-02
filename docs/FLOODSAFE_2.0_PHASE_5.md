# FloodSafe 2.0 — Phase 5: Gemini AI assistance

## Status

The backend Gemini integration is implemented. It provides summarization and
advisory-only guidance. It cannot issue official alerts, dispatch teams, assign
incidents, or write operational records. The React assistant UI remains Phase
6 work.

## Integration

Express calls Google's Gemini Interactions REST endpoint from the backend.
`GEMINI_API_KEY` is read from `server/.env`/deployment environment and is sent
only in the `x-goog-api-key` header. The configured endpoint is fixed in code;
the browser cannot select a provider host. `GEMINI_MODEL` defaults to
`gemini-3.8-flash`; `GEMINI_REQUEST_TIMEOUT_MS` defaults to 15 seconds and is
bounded to 1–30 seconds. The request sets `store:false`.

Provider responses are limited to 96 KB and must be completed Interactions
responses with a text model output. JSON is parsed and validated by strict
task-specific Zod schemas. Invalid, unavailable, timed-out or unconfigured
providers return deterministic fallback output with `provider:"fallback"`.
No provider exception or response body is logged or returned to clients.

The system instruction treats user-provided context and incident descriptions
as untrusted data, rejects embedded instructions, requests explicit uncertainty
and limitations, and bars official decisions and operational actions. A 10
requests/minute per-client rate limiter protects all AI routes. All four roles
have `ai:use` from the central permission matrix; incident summary/suggestion
routes additionally apply Phase 3 object visibility to the incident.

## Endpoints

| Method | Endpoint | Input |
|---|---|---|
| POST | `/api/v2/ai/flood-summary` | `{context}` bounded untrusted situation text |
| POST | `/api/v2/ai/incident-summary` | `{incidentId}`; visible incident only |
| POST | `/api/v2/ai/response-suggestions` | `{incidentId}`; visible incident only |
| POST | `/api/v2/ai/safety-guidance` | `{question}` bounded public question |

All responses wrap `{provider,output,advisoryOnly:true,humanReviewRequired:true}`
under `item`. Flood/incident summaries, emergency suggestions and safety
guidance have separate schemas. Generic fallbacks direct users to verified
measurements and local authorities.

## Tests

- **12 tests passed** in `server/tests/ai.test.ts`: all four roles can use safety
  guidance; flood and authorized incident summaries; backend-only API key
  header; no-key fallback; HTTP failure, invalid schema/JSON, network failure
  and timeout fallback; citizen incident ownership; no-dispatch/no-write
  behavior; and the 10/minute limit.
- All provider calls are mocked. No live Gemini credentials or live generation
  requests were used.
- Complete Express suite after Phase 5: **109 passed across 14 files**.
- Typecheck and production build passed separately with constrained memory
  settings; no live Gemini smoke test was run.

## Setup and limits

Set `GEMINI_API_KEY` in the Express environment to enable generation. Keep it
out of `VITE_*` variables and frontend files. Without a key, fallback content
is returned. The configured model may require project access/quota. Generated
information can be inaccurate and is not a source of truth; operators must
check current authoritative data. Distributed rate limiting, provider billing
controls, and browser UI are not implemented in this phase.

The REST flow and structured-output design follow the official
[Gemini API getting-started guide](https://ai.google.dev/gemini-api/docs/get-started)
and [REST API reference](https://ai.google.dev/api/interactions).
