# Work log

Written record of the analysis, changes, verification and open items for the
Repair Desk voice agent assignment. Times are local (Asia/Kolkata context for
the demo date; machine clock is used for session timestamps).

Session date: 2026-12-27

---

## 1. Inputs reviewed

Read and analysed in full before changing anything:

| Document | Purpose |
|---|---|
| [VOICE_AGENT_ARCHITECTURE.md](../VOICE_AGENT_ARCHITECTURE.md) | Component, graph, voice-path, data and deployment diagrams |
| [HOSTED_DELIVERY_PLAN.md](../HOSTED_DELIVERY_PLAN.md) | Goal, scope, milestones A–G, launch acceptance |
| [PROJECT_PLAN.md](../PROJECT_PLAN.md) | Requirements, stack, test matrix, hosting plan |
| [README.md](../README.md) | Setup, deployment, API, verification instructions |

## 2. Baseline state on arrival

- TypeScript build passed; Vite bundle produced.
- `npm test` without database URLs: **20 passed, 7 skipped** (the PostgreSQL and
  MongoDB suites and the booking-operations suite skip when their URLs are unset).
- Uncommitted work in progress was already present:
  - `docs/operations.md`, `sql/operations.sql`, `src/operations.ts`,
    `tests/operations.test.ts`, `web/operations.tsx` (modified)
  - `docs/exotel-booking-tools.json` (untracked)
- The WIP added five voice-agent booking actions plus `confirmed_at` tracking.
  It built and its tests passed, so it was kept and completed rather than reverted.
- Docker Compose PostgreSQL 17 and MongoDB 8 were already running.

## 3. Problems found

| # | Severity | Problem | Evidence |
|---|---|---|---|
| 1 | High | Custom error handler reported framework client errors as HTTP 500. A form-encoded POST returned 500 instead of 415. | `server-out.log`: `FST_ERR_CTP_INVALID_MEDIA_TYPE` with `res.statusCode: 500` |
| 2 | High | `POST` with `Content-Type: application/json` and no body failed. This is the shape a reviewer's `curl -H "Content-Type: application/json" -X POST` sends to `/api/scenarios/:id/run`, which documents no payload. | `Body cannot be empty when content-type is set to 'application/json'` → 500 |
| 3 | Low | Missing favicon produced 404s on every page load. | Browser console: `favicon.ico` 404 |
| 4 | Low | README did not document the five `/api/operations/agent/*` actions added by the WIP. | README API table had only demo routes |
| 5 | Low | `server.pid` would have been committed (not covered by `.gitignore`). | `git status --porcelain` showed `?? server.pid` |

## 4. Changes made

| File | Change |
|---|---|
| `src/server.ts` | Registered an `application/json` parser that accepts an empty body as `{}` and reports malformed JSON as 400. |
| `src/server.ts` | Error handler now preserves framework 4xx status codes (415, 400) instead of converting them to 500. |
| `web/index.html` | Added an inline SVG favicon to remove the 404. |
| `README.md` | Added a **Booking operations API** table for the nine booking routes and a note on body/content-type handling. |
| `README.md` | Added an **Account-dependent items still pending** table (public URL, LangSmith traces, Exotel, model-backed extraction). |
| `.gitignore` | Added `*.pid`. |

The pre-existing WIP in `src/operations.ts`, `sql/operations.sql`,
`tests/operations.test.ts`, `web/operations.tsx` and `docs/operations.md`
was verified and committed as-is with the fixes above.

## 5. Verification results

### Build and tests

| Check | Command | Result |
|---|---|---|
| Type check + bundle | `npm run build` | ✅ clean (`tsc` then `vite build`) |
| Full test suite with databases | `TEST_DATABASE_URL=… TEST_MONGODB_URL=… npm test` | ✅ **27/27 passed, 0 skipped** (4 files) |
| Examples regeneration | `npm run examples` | ✅ 10 JSONL lines, 8 scenario results |

### Live server (port 3999, `OPERATIONS_ENABLED=true`)

`GET /api/health` → `{"status":"ok","mode":"database","documentSync":"ready","operationsEnabled":true}`

### Eight assignment scenarios

| Case | Outcome | Reason | Notable effect |
|---|---|---|---|
| 1 Invalid keypad | `active` | Invalid keypad selection. | Bounded retry retained |
| 2 No answer | `no_answer` | No response; retain booking for human follow-up. | Booking kept |
| 3 Confirmation retracted | `cancelled` | Customer corrected the earlier confirmation. | **V11 promoted** from waiting list |
| 4 Unclear time | `handoff` | Customer intent or time is unclear. | Human handoff |
| 5 Full slot | `handoff` | Requested slot is full. | Original booking preserved |
| 6 Urgent report | `handoff` | Urgent appliance report requires immediate human review. | Steps include Human handoff |
| 7 Unknown price | `handoff` | No matching FAQ answer. | Steps include FAQ retrieval |
| 8 Opt out | `opted_out` | Customer requested no further calls. | Further contact blocked |

All eight returned HTTP 200.

### Error handling after the fix

| Request | Before | After |
|---|---|---|
| Empty JSON body | 500 | **200** |
| Form-encoded body | 500 | **415** |
| Malformed JSON | 500 | **400** |
| Bad UUID path param | 500 | **400** |
| Unknown route | 404 | **404** |

### Booking conflict (duplicate slot prevention)

Filled **all 16 technicians** at `2099-12-01 09:00`, then attempted to move an
outside booking into that slot:

- availability at that slot: **0 free technicians**
- `POST /api/operations/agent/reschedule` → **HTTP 409** `Requested slot is unavailable`
- the booking was **preserved** at its original `2099-12-15 14:00`, status `booked`

This matches the architecture rule: *a reschedule retains the original booking if
no replacement is available.*

### Booking agent actions (live)

`lookup` → `confirm` (idempotent: second call returned the same `confirmedAt`) →
`availability` (44 open rows) → `reschedule` (moved and cleared `confirmedAt`) →
`cancel` (status `cancelled`). All HTTP 200.

### Persistence

| Store | Measurement |
|---|---|
| PostgreSQL | 67 runs · 110 call responses · 682 schedule rows · outbox **110/110 delivered** |
| MongoDB | 23 conversations · 9 handoffs · 30 conversation events |

Outbox fully delivered confirms document synchronisation after relational commits.

### Browser

Dashboard rendered with no console errors after the favicon fix:
10 booked visits, 3 technicians, 4 waiting customers, 8 scenario cards.

## 6. Commit

```
83ffa81 Add voice-agent booking actions and fix API error handling
9 files changed, 230 insertions(+), 5 deletions(-)
```

Committed: `.gitignore`, `README.md`, `docs/exotel-booking-tools.json`,
`docs/operations.md`, `sql/operations.sql`, `src/operations.ts`, `src/server.ts`,
`tests/operations.test.ts`, `web/operations.tsx`.

## 7. Decisions taken during the session

1. **Exotel scope** — first chosen as *documented only* (no charges, no telephony
   risk), consistent with the delivery plan keeping real telephony outside the
   initial release. The user later requested **real phone calls**, which is now
   pending the items in section 8.
2. **No paid services enabled** — nothing that bills has been switched on.
3. **No real customer data introduced** — the demo continues to use fictional
   seed data, as the assignment brief specifies.

## 8. Open items (blocked on owner-supplied input)

| Item | Waiting for |
|---|---|
| Public HTTPS URL | Neon `DATABASE_URL`, MongoDB Atlas `MONGODB_URL`, Render API key, GitHub token |
| Hosted LangSmith traces (one success, one failure) | `LANGSMITH_API_KEY` |
| Real Exotel calls | `EXOTEL_ACCOUNT_SID`, `EXOTEL_API_KEY`, `EXOTEL_API_TOKEN`, `EXOTEL_CALLER_ID`, `EXOTEL_FLOW_ID`; **explicit cost approval** (the cost question was left unanswered); a consented, verified destination number |
| Call audio bridged to our agent | Unimplemented — `src/exotel.ts` only connects a call to an existing Exotel flow. A Voicebot/AgentStream bridge plus speech recognition and synthesis are still required before a real call can converse with the LangGraph agent. |
| Model-backed extraction | An Ollama instance or an eligible `GROQ_API_KEY`. Default `MODEL_PROVIDER=rules` needs no key. |

## 9. Reproduce this verification

```powershell
npm ci
docker compose up -d
Copy-Item .env.example .env
npm run build
$env:TEST_DATABASE_URL="postgresql://repair:repair_demo@localhost:5432/repair"
$env:TEST_MONGODB_URL="mongodb://localhost:27017"
npm test
npm start
```

Then `POST /api/scenarios/1/run` … `/8/run` and inspect `sql/tomorrow_schedule.sql`
plus `docs/handoffs.mongodb.js` for the stored results.

---

# Session 2 — Remove fictional data, wire real Exotel credentials

## 10. Requested changes

1. *"i dont want any simulated data"* / *"i can see fake data remove all that"* —
   remove the invented customers, technicians and visits from the running app.
2. *"okie connect exotel"* — connect the real Exotel account.

## 11. No real data source exists (checked, not assumed)

Before removing anything the environment was inspected for a genuine source of
data to replace the seed:

| Checked | Result |
|---|---|
| Process environment variables | Only local Docker URLs. `GROQ_API_KEY` and `LANGSMITH_API_KEY` empty. No CRM or booking API. |
| `.env` | `localhost:5432` and `localhost:27017` only — this project's own containers. |
| Data files in the repo | Only this project's own artifacts. |
| PostgreSQL databases | `postgres`, `repair` (ours). |
| MongoDB databases | `repair_voice`, `repair_voice_test` (ours). |
| Docker containers | Ours, plus unrelated local projects — no repair booking system. |

**Conclusion: there is no real customer or booking data available here.** The
removal therefore produces an empty workspace rather than a populated one.

## 12. Changes made

### 12.1 Fictional dataset is now opt-in (`src/domain.ts`)

`seed()` returns an empty snapshot unless `SEED_DEMO_DATA=true`. With the flag off
a run creates no customers, visits, technicians, waiting entries or schedule
rows, so the dashboard, schedule and waiting list show no invented records.
`emptySeed()` is exported for reuse.

`vitest.config.ts` sets `SEED_DEMO_DATA=true` for tests only, because the suite
asserts against the fixture. The running application does not opt in.
`.env` sets `SEED_DEMO_DATA=false`; `.env.example` documents both values.

### 12.2 Exotel regional host (`src/exotel.ts`, `scripts/call.ts`)

The account supplied in this session is a **Singapore** account
(`api.exotel.com`), while the adapter hardcoded `api.in.exotel.com` (Mumbai).
The host is now configurable through `EXOTEL_HOST`, defaults to the Mumbai host,
and is validated against `*.exotel.com` before use. `scripts/call.ts` passes it
through. Three tests cover the Singapore host, the default host and rejection of
a host outside `exotel.com`.

### 12.3 UI copy (`web/main.tsx`)

- Sidebar badge: "Fictional data only" -> "No real customer data".
- Scenario subtitle: "fresh mock dataset" -> "fresh workspace".
- Footer: "Mock operations workspace" -> "Voice operations workspace".
- Schedule table shows an explicit empty-state row instead of nothing.
- Scenario runner maps "Select a booked visit" to an explanation of why the
  workspace is empty.

## 13. Exotel configuration

Six values were supplied and are stored in `.env` (gitignored):

| Variable | Value | Validation |
|---|---|---|
| `EXOTEL_ACCOUNT_SID` | `voice17` | format OK |
| `EXOTEL_API_KEY` | 48 hex chars | format OK |
| `EXOTEL_API_TOKEN` | 48 hex chars | format OK |
| `EXOTEL_HOST` | `api.exotel.com` | matches `*.exotel.com` |
| `EXOTEL_CALLER_ID` | `08040270209` | from the supplied ExoNumbers screenshot (trial number) |
| `EXOTEL_FLOW_ID` | `1430943` | from the supplied flow screenshot |

The credentials were confirmed against the live API with a **read-only** request:
`GET https://api.exotel.com/v1/Accounts/voice17.json` returned **HTTP 200**,
`Type: Trial`, `Status: active`, `KycStatus: notstarted`.

**No call has been placed.** Dialling needs the destination number and explicit
approval. The account's `KycStatus: notstarted` may block outbound calls.

## 14. Verification after these changes

- `npm run build` clean.
- `npm test` with `TEST_DATABASE_URL`/`TEST_MONGODB_URL`: **30/30 passed**
  (27 before, plus 3 new Exotel host tests).
- Server restarted with `SEED_DEMO_DATA=false`; `POST /api/runs` returns
  `customers: 0`, `visits: 0`, `technicians: 0`, `waiting: 0`, `schedule: 0`.
- Browser check of Overview and Schedule: no invented names, empty schedule
  table, waiting list reads "No customers waiting."
- `POST /api/scenarios/1/run` and `/6/run` now return
  **400 "Select a booked visit"** — expected, because the scenarios act on visit
  `V1`, which no longer exists.

## 15. Consequence, stated plainly

Removing the dataset removes the only data the application had. The eight
assignment scenarios, the dashboard figures and `docs/scenario-results.json`
all depend on it, so the demo no longer runs end to end. Restoring it is one
value: `SEED_DEMO_DATA=true`. Replacing it with real records needs a real data
source, which section 11 shows does not exist in this environment.

## 16. Open items after session 2

| Item | Waiting for |
|---|---|
| Real data (the only blocker with no path) | A booking/CRM API with base URL, auth and schema, or a CSV/JSON export of genuine records |
| Exotel test call | The `+91` destination number (verified in the account, with consent) and an explicit go-ahead |
| Exotel audio bridged to our agent | Unimplemented — `src/exotel.ts` only connects a call to an existing Exotel flow |
| Public HTTPS URL | Neon `DATABASE_URL`, MongoDB Atlas `MONGODB_URL`, Render API key, GitHub token |
| Hosted LangSmith traces | `LANGSMITH_API_KEY` |
| Model-backed extraction | An Ollama instance or an eligible `GROQ_API_KEY` |

---

# Session 3 — The assignment brief overrides the removal

## 17. What the brief actually says

The owner supplied `Shramii - AI-ML Interns Assignment.pdf` (3 pages). Two
clauses overturn the work in session 2:

> **"Use mock data only."**

> **"A telephony trial account (such as Twilio or Exotel) is welcome, but a text
> or voice simulation is acceptable."**

So the mock dataset is a requirement of the assignment, not simulated data to be
removed. And Exotel is explicitly optional — the text simulation the codebase
already performs satisfies the brief.

The brief also requires **"LangSmith: trace your runs and share one successful
and one failed trace"**, and lists it under *What to submit* alongside the demo
video. That is the one deliverable still outstanding.

## 18. Reversal

- `.env` and `.env.example`: `SEED_DEMO_DATA` back to `true`, with comments
  stating that the brief requires the fixture.
- `README.md`: the "workspace starts empty" section replaced with "The mock
  dataset", which records the brief's wording and explains the `false` option.
- Scope section corrected to say the product uses the brief's mock dataset.
- Pending-items table corrected: the "no real data source" row is gone, because
  real data was never wanted; the LangSmith row is marked required.
- Added an **Assignment brief compliance** table mapping every brief
  requirement to the file that satisfies it.

## 19. Verification after the reversal

| Check | Result |
|---|---|
| `npm run build` | clean |
| `npm test` | **30/30 passed** |
| `POST /api/runs` | 14 customers, 14 visits, 3 technicians, 4 waiting, 10 schedule |
| All 8 scenarios | **HTTP 200**, with these outcomes |

| Case | Status | Reason |
|---|---|---|
| 1 | `active` | Invalid keypad selection. |
| 2 | `no_answer` | No response; retain booking for human follow-up. |
| 3 | `cancelled` | Customer corrected the earlier confirmation. |
| 4 | `handoff` | Customer intent or time is unclear. |
| 5 | `handoff` | Requested slot is full. |
| 6 | `handoff` | Urgent appliance report requires immediate human review. |
| 7 | `handoff` | No matching FAQ answer. (steps include `FAQ retrieval`) |
| 8 | `opted_out` | Customer requested no further calls. |

These match `docs/scenario-results.json` and the brief's eight cases.

## 20. What remains

| Item | Needed for | Status |
|---|---|---|
| `LANGSMITH_API_KEY` | Required deliverable — two traces | Script written in `scripts/traces.ts`, ready to run |
| Public URL | Not in the brief | Optional |
| Exotel call | Optional per the brief | Configured; text simulation already satisfies it |
| Model-backed extraction | Not in the brief | Optional; rules-based default works |

## 21. Note on session 2

Session 2 removed the dataset on the owner's instruction. That instruction
conflicted with the brief, which was not available at the time. The removal was
correct against what was asked and wrong against the assignment; it has been
reversed here. The `SEED_DEMO_DATA` flag was kept because it costs nothing and
makes the dependency explicit rather than hidden.

---

# Session 4 — LangSmith traces captured

## 22. What happened

The owner supplied a LangSmith API key. It was first pasted into the wrong
variable (`GROQ_API_KEY` instead of `LANGSMITH_API_KEY`), which was detected by
inspecting the value shape rather than printing it: the value began `lsv2_p`,
the LangSmith prefix, while a Groq key begins `gsk_`. The key was moved to
`LANGSMITH_API_KEY`, `GROQ_API_KEY` was cleared, and `LANGSMITH_TRACING` was set
to `true`. No secret value was printed at any point.

## 23. Captured traces

`npm run traces` produced both required runs:

| Name | Status | Error |
|---|---|---|
| `Demo success — confirmed visit` | `success` | none |
| `Demo failure — invalid structured output` | `error` | `Invalid input: expected string, received number` at `path: applianceProblem` |

Run IDs: `01a2b6db-613b-7000-8000-00433dbb7dde` and
`01a2b6db-6185-7000-8000-01a9ebfdc8d7`.

## 24. Sharing

`npm run traces -- --share` failed with `404 Not Found` from the SDK's
`shareRun`. The legacy `POST /runs/{id}/share` returns `405`, and
`POST /api/v2/runs/{id}/share` returns `400` until the body contains
`session_id` and `trace_id`. Sending those two fields returned `200` and a
`share_token` for each run.

Public links, both confirmed HTTP 200 without authentication:

- Success: `https://smith.langchain.com/public/ff89c5f3-8ee0-4552-8933-dfa52404fb75/r`
- Failure: `https://smith.langchain.com/public/12870350-82cc-480a-99e5-82cc264f2768/r`

The v2 contract is recorded in the README so the step is reproducible.

## 25. Status

Every requirement in `Shramii - AI-ML Interns Assignment.pdf` is now covered.
The README carries a compliance table mapping each requirement to the file
that satisfies it. Public hosting, a real Exotel call and model-backed
extraction remain optional: the brief accepts a text simulation and asks for
no model training.
