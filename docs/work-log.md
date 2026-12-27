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
