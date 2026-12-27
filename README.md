# Repair Desk · Voice AI Agent

A publicly deployable TypeScript application for a fictional appliance repair service. It simulates customer calls, extracts Hindi and English details, answers questions from a small FAQ and allocates tomorrow's technician visits.

## Demo features
- Operations dashboard with 10 booked visits, 3 technicians and 4 waiting customers
- Interactive keypad and text conversation, with optional browser speech input and read-aloud
- Eight assignment scenarios, each in an independent workspace
- LangGraph calling, detail, decision and human-handoff nodes
- LangChain prompt and structured extraction with Zod validation
- FAQ retrieval using TF-IDF similarity and curated evidence matching
- PostgreSQL transactional scheduling and MongoDB conversation documents
- One-line decision reasons, extracted JSON, schedule and human review queue

## Live deployment

Public URL is not configured yet. Use the deployment steps below to publish it. The hosted service requires PostgreSQL and MongoDB connection URLs. It does not silently switch to in-memory storage.

## Requirements
- Node.js 24 LTS and npm
- PostgreSQL and MongoDB, provided locally by Docker Compose or by hosted database accounts
- Optional Ollama instance or Groq account for model-backed extraction
- Optional LangSmith account for shared traces

## Run the complete application for development

```powershell
npm ci
docker compose up -d
Copy-Item .env.example .env
npm run build
npm start
```

Open the address printed by the server. This is a development fallback. The hosted setup below is the intended reviewer experience.

The server creates PostgreSQL tables on startup and creates MongoDB indexes when document sync becomes available. Each new demo workspace receives fictional seed data. The demo uses Asia/Kolkata for tomorrow's date. The database schema is in [sql/schema.sql](sql/schema.sql).

For a quick UI preview without databases, set DEMO_MEMORY=true in the local .env file. This mode is rejected on Render and does not satisfy database persistence checks.

## Hosted deployment

The deployment manifest is [render.yaml](render.yaml). The zero-cost target uses Render Free for the app, Neon Free for PostgreSQL and MongoDB Atlas M0 for documents. Check current provider limits and account eligibility before creating resources. Free services can sleep or exhaust quotas.

1. Put this repository in an owner-controlled GitHub repository.
2. Create a Neon Free PostgreSQL project and a MongoDB Atlas M0 cluster. Obtain their connection URLs.
3. In Render, create a Blueprint from this repository using render.yaml and select the Free instance.
4. Supply DATABASE_URL and MONGODB_URL in the service environment. Set MONGODB_DB to repair_voice. Use the connection options supplied by each database provider.
5. Deploy. The build compiles TypeScript and bundles the frontend. Render runs npm start.
6. Open the service's HTTPS URL. Run all eight cases, inspect the schedule and verify a handoff document in MongoDB.
7. Add the verified public URL to this README.

Render Free can take roughly a minute to wake after inactivity. If quotas are exhausted, the service may be suspended. Do not enable paid upgrades without the owner's approval.

## Model and speech modes

The default MODEL_PROVIDER=rules runs deterministic extraction through a LangChain prompt pipeline without an API key. It handles the documented examples and simple natural replies. It is not a general-purpose language model.

For model-backed extraction, choose one:

- MODEL_PROVIDER=ollama with OLLAMA_MODEL and OLLAMA_BASE_URL pointing to an available Ollama instance. This requires compute where Ollama runs.
- MODEL_PROVIDER=groq with GROQ_API_KEY and optionally GROQ_MODEL. Choose an eligible free provider plan and check its quotas before enabling. Mock replies are sent to the provider. Model failures route to human review.

The browser can read replies aloud and may offer speech recognition. Recognition availability and processing depend on the browser. Speech is opt-in and may use browser-vendor services. Text and keypad input work without a microphone. Real phone calls require a separate telephony integration and may cost money.

## Data ownership

### The mock dataset

The assignment brief states **"Use mock data only."** `SEED_DEMO_DATA=true` is
therefore the default: a run loads 14 customers, 14 visits, 3 technicians,
4 waiting-list entries and a 10-slot schedule for tomorrow, which is exactly the
scenario the brief describes.

Setting `SEED_DEMO_DATA=false` in `.env` starts every run with no customers,
visits or slots. In that mode the dashboard and schedule show an explicit empty
state, and the eight scenarios return `400 Select a booked visit` because there
is nothing to confirm, cancel or reschedule. Use it only when you want a blank
workspace; the assignment deliverables need the fixture.

The test suite sets `SEED_DEMO_DATA=true` for itself in `vitest.config.ts`, so
the tests and `docs/scenario-results.json` are reproducible either way.

The separate [booking operations workspace](docs/operations.md) supports
persistent appointments and a browser voice guide. It is disabled by default
and intended for local evaluation. The Exotel adapter can submit calls to an
existing flow, but the live conversational audio bridge remains unimplemented.

PostgreSQL stores customers, technicians, visits, waiting-list positions, call responses, sessions and final schedules. Transactions lock the demo workspace while allocating slots. A unique constraint on run, technician and slot prevents duplicate allocation. Fixed slots do not overlap.

MongoDB stores conversation documents, extracted JSON and decision history. Documents vary by turn and are convenient to inspect as a single conversation. The PostgreSQL outbox records pending document writes. A background flush retries delivery, and revision numbers prevent older writes from replacing newer documents.

The dashboard can operate while document sync is unavailable, provided PostgreSQL is available. The health endpoint reports documentSync as ready, pending or unavailable. Pending writes remain in PostgreSQL until delivered. MongoDB documents may be behind during an outage, so verify sync before inspecting them for the assignment.

- [Tomorrow's schedule query](sql/tomorrow_schedule.sql)
- [Human handoff document query](docs/handoffs.mongodb.js)
- [Architecture and diagrams](VOICE_AGENT_ARCHITECTURE.md)
- [Booking integration design](docs/booking-integration.md)

## Verification

```powershell
npm test
npm run build
```

Database integration tests run when TEST_DATABASE_URL and TEST_MONGODB_URL are set. Use dedicated test databases or a local Compose instance.

```powershell
$env:TEST_DATABASE_URL="postgresql://repair:repair_demo@localhost:5432/repair"
$env:TEST_MONGODB_URL="mongodb://localhost:27017"
npm test
```

Tests cover the eight cases, bilingual extraction, clarification, known and unknown FAQ answers, cancellation, waiting-list promotion, reschedule conflicts, duplicate events, opt-out, concurrent allocation and document persistence.

Those tests run against the assignment fixture with `SEED_DEMO_DATA=true`, which the test config sets for them. `docs/scenario-results.json` and the JSONL examples were produced the same way. Against an empty workspace the scenario endpoints return `400 Select a booked visit`.

- [Actual scenario results](docs/scenario-results.json)
- [Ten extraction examples](data/extraction-examples.jsonl)
- [Three-minute narrated walkthrough](docs/demo-walkthrough.mp4)
- [Walkthrough script](docs/demo-script.md)
- [Work log — analysis, fixes and verification record](docs/work-log.md)

Regenerate the examples with npm run examples.

## LangSmith traces

Hosted traces require a user-owned LangSmith account and API key. Set `LANGSMITH_API_KEY` and `LANGSMITH_TRACING=true` in `.env`, then run:

```powershell
npm run traces
```

The script records a successful workflow and an intentionally failed structured-output validation, which is what the brief asks for — one successful trace and one failed trace.

**The two submitted traces:**

| Trace | Outcome | Public link |
|---|---|---|
| `Demo success — confirmed visit` | `success` | https://smith.langchain.com/public/ff89c5f3-8ee0-4552-8933-dfa52404fb75/r |
| `Demo failure — invalid structured output` | `error` — `Invalid input: expected string, received number` at `path: applianceProblem` | https://smith.langchain.com/public/12870350-82cc-480a-99e5-82cc264f2768/r |

Both links are public and were confirmed to return HTTP 200 without authentication.

`npm run traces -- --share` publishes links through the SDK. If that returns
`404`, create them through `POST /api/v2/runs/{id}/share` with a JSON body of
`{"session_id": ..., "trace_id": ...}`, which is the current v2 contract.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | Service status |
| GET | /api/scenarios | Scenario catalogue |
| POST | /api/runs | Create an isolated workspace |
| GET | /api/runs/:runId | Read schedule and mock records |
| GET | /api/runs/:runId/sessions | Read conversation sessions |
| POST | /api/runs/:runId/sessions | Start a simulated call with visitId and language |
| POST | /api/runs/:runId/sessions/:sessionId/events | Submit eventId and input |
| POST | /api/scenarios/:id/run | Run a scenario in a fresh workspace |

An input has kind key, text or no_answer and a string value. Reusing an event ID with the same input returns the original result. A different input with the same ID is rejected.

Requests with no payload may omit the body. Empty or malformed JSON bodies return 400 and unsupported content types return 415 rather than a server error.

### Booking operations API

Enabled only when `OPERATIONS_ENABLED=true` with PostgreSQL available. These are the local-evaluation booking routes described in [operations](docs/operations.md); they are not exposed on the public demo.

| Method | Path | Purpose |
|---|---|---|
| GET | /api/operations | Technicians and bookings |
| GET | /api/operations/availability?visitDate=YYYY-MM-DD | Open technician slots for a date |
| GET | /api/operations/bookings/:id | Read one booking |
| POST | /api/operations/bookings/:id/confirm | Confirm a booked visit |
| POST | /api/operations/agent/lookup | Voice-agent lookup by bookingId |
| POST | /api/operations/agent/confirm | Voice-agent confirmation |
| POST | /api/operations/agent/cancel | Voice-agent cancellation |
| POST | /api/operations/agent/availability | Voice-agent availability check |
| POST | /api/operations/agent/reschedule | Move a booking to a free slot |

Request and response shapes for the five `agent` actions are in [exotel-booking-tools.json](docs/exotel-booking-tools.json). Rescheduling checks availability first and keeps the original booking when no replacement slot exists.

## Scope

This is a hosted assignment product using the mock dataset the brief specifies. It does not place calls, connect to a real booking system or provide a live operator console. A telephony account is optional per the brief and a text simulation is acceptable. Do not enter real customer details.

## Account-dependent items still pending

Everything below needs an owner-supplied account or key. Nothing is blocked on them for local review.

| Item | Status | Needs |
|---|---|---|
| Public HTTPS URL | Pending | Neon and MongoDB Atlas connection strings plus a Render Blueprint deployment |
| **LangSmith traces (one success, one failure)** | **Done** | Two public links are in the LangSmith traces section above. |
| Exotel telephone calls | Optional per the brief | Six values are set and the account was verified live over a read-only API call (HTTP 200, Trial, active). Still needed: a whitelisted `+91` destination number, the owner's explicit go-ahead, and KYC (`KycStatus` is `notstarted`). The brief accepts a text simulation, so this is a bonus, not a blocker. |
| Model-backed extraction (Ollama or Groq) | Optional | An Ollama instance or an eligible `GROQ_API_KEY`. The default `MODEL_PROVIDER=rules` needs no key. |

## Assignment brief compliance

Checked against `Shramii - AI-ML Interns Assignment.pdf`.

| Brief requirement | Where it lives | Status |
|---|---|---|
| Calling agent — "Press 1/2/3", save every response incl. no answer and wrong key | `src/agent.ts` (`calling` node), `demo_runs`/`call_responses` tables | ✅ |
| Detail agent — appliance problem, landmark, slot; Hindi or English → JSON | `src/extract.ts`, `DetailsSchema` | ✅ |
| Decision agent — build schedule, fill from waiting list, human handoff, one-line reason | `src/domain.ts` (`advance`, `applyDecision`) | ✅ |
| Integration design, one page, no code | `docs/booking-integration.md` | ✅ |
| LangGraph — state, conditional routing, human handoff | `src/agent.ts` `StateGraph`, `.addConditionalEdges` → `human` node | ✅ |
| LangChain — model calls, prompts, structured output | `src/agent.ts` prompts, `DetailsSchema` | ✅ |
| RAG — FAQ + price list, unknown answer → human | `src/agent.ts` `retrieve()`, FAQ store | ✅ |
| LangSmith — one success + one failed trace | `scripts/traces.ts`, links in README → LangSmith traces | ✅ |
| PostgreSQL — schema + SQL listing tomorrow's schedule by technician | `sql/schema.sql`, `sql/tomorrow_schedule.sql` | ✅ |
| MongoDB — one saved document + query for human-handoff cases | `docs/handoffs.mongodb.js` | ✅ |
| README explains why each data kind belongs in its database | `README.md` → Data ownership | ✅ |
| Same technician slot cannot be booked twice | unique constraint on run + technician + slot; 409 on conflict | ✅ |
| 8 test case results | `docs/scenario-results.json` | ✅ |
| 10 JSONL training examples (Hindi/English → JSON) | `data/extraction-examples.jsonl` | ✅ |
| Flow diagram | `VOICE_AGENT_ARCHITECTURE.md` | ✅ |
| README + setup steps | `README.md` | ✅ |
| 3 minute demo video | `docs/demo-walkthrough.mp4` (exactly 03:00) | ✅ |
| Mock data only | `SEED_DEMO_DATA=true` default | ✅ |
| Telephony trial (optional; text simulation acceptable) | `src/exotel.ts` configured, not dialled | ✅ optional |

**Every item in the brief is now covered.** The remaining rows in the table above are optional: public hosting, a real Exotel call and model-backed extraction are not required by the brief, which accepts a text simulation and does not ask for model training.

## References
- https://docs.langchain.com/oss/javascript/langgraph/overview
- https://docs.langchain.com/oss/javascript/langchain/structured-output
- https://docs.langchain.com/langsmith/manage-trace
- https://render.com/docs/free
- https://neon.com/docs/introduction/plans
- https://www.mongodb.com/docs/atlas/reference/free-shared-limitations
- https://console.groq.com/docs/rate-limits
