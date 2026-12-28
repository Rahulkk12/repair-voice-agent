# Submission — Voice AI Agent Assignment

**To:** hr@shramii.com
**Subject:** Assignment Submission — Voice AI Agent | Rahul [Your Last Name]
**Full name:** Rahul [Your Last Name]
**Received:** 26 December 2026
**Deadline:** 28 December 2026 (2 days from receipt)

---

## Email body

Dear Team Shramii,

Thank you for the opportunity. Please find my submission for the **Voice AI Agent** assignment below.

**Full name:** Rahul [Your Last Name]
**Code repository:** https://github.com/Rahulkk12/repair-voice-agent

The repository is public and includes the README with complete setup instructions, the flow diagram, the integration design page, the eight test-case results, and the ten JSONL samples. All items listed under *What to submit* are included in the repository and summarised in its compliance table.

**Attachments:**

- `demo-walkthrough.mp4` — 3-minute demo video (03:00)

**LangSmith traces:**

| Trace | Status | Link |
|---|---|---|
| Demo success — confirmed visit | `success` | https://smith.langchain.com/public/ff89c5f3-8ee0-4552-8933-dfa52404fb75/r |
| Demo failure — invalid structured output | `error` | https://smith.langchain.com/public/12870350-82cc-480a-99e5-82cc264f2768/r |

Both links are public and open without authentication.

**A brief summary of the work:**

The agent is built with LangGraph for state management, conditional routing and human handoff, and LangChain for prompts and structured output extraction. It uses PostgreSQL for booking and schedule data and MongoDB for conversation transcripts and human-handoff records, with the rationale for that split documented in the README. A retrieval step answers common questions from an FAQ, and unclear or urgent cases are routed to a human with a recorded one-line reason.

The dataset is mock data only, as specified in the brief. All eight test cases return the expected outcomes, and the automated test suite passes 30 of 30 tests.

I used AI coding tools and am prepared to walk through any part of the implementation in detail during the 20-minute review.

Thank you for your time. Please let me know if you need anything further.

Best regards,
Rahul [Your Last Name]
[Your Phone Number]
[Your Email Address]

---

## Deliverables checklist

Every item required under *What to submit* in the assignment brief.

| # | Item | Where | Status |
|---|---|---|---|
| 1 | Code repository | https://github.com/Rahulkk12/repair-voice-agent | ✅ public |
| 2 | README + setup instructions | `README.md` | ✅ |
| 3 | Demo video (3 minutes) | `docs/demo-walkthrough.mp4` — `00:03:00`, 2.2 MB | ✅ attach to email |
| 4 | LangSmith — one successful trace | https://smith.langchain.com/public/ff89c5f3-8ee0-4552-8933-dfa52404fb75/r | ✅ public |
| 5 | LangSmith — one failed trace | https://smith.langchain.com/public/12870350-82cc-480a-99e5-82cc264f2768/r | ✅ public |
| 6 | Flow diagram | `VOICE_AGENT_ARCHITECTURE.md` | ✅ |
| 7 | Integration design (1 page) | `docs/booking-integration.md` | ✅ |
| 8 | 8 test-case results | `docs/scenario-results.json` | ✅ |
| 9 | 10 JSONL samples | `data/extraction-examples.jsonl` (10 lines) | ✅ |
| 10 | PostgreSQL schema | `sql/schema.sql` | ✅ |
| 11 | Schedule-by-technician SQL | `sql/tomorrow_schedule.sql` | ✅ |
| 12 | MongoDB document + handoff query | `docs/handoffs.mongodb.js` | ✅ |
| 13 | Explanation of the database split | `README.md` | ✅ |
| 14 | Work log | `docs/work-log.md` (4 sessions) | ✅ |

---

## Brief compliance

| Brief requirement | Where it is satisfied |
|---|---|
| Repo + README with setup steps | `README.md` |
| 3-minute demo video | `docs/demo-walkthrough.mp4` (`00:03:00`) |
| One successful + one failed LangSmith trace | Links above |
| Flow diagram | `VOICE_AGENT_ARCHITECTURE.md` |
| Integration design page | `docs/booking-integration.md` |
| 8 test-case results | `docs/scenario-results.json` |
| 10 JSONL samples | `data/extraction-examples.jsonl` |
| PostgreSQL schema + schedule-by-technician SQL | `sql/schema.sql`, `sql/tomorrow_schedule.sql` |
| MongoDB document + human-handoff query | `docs/handoffs.mongodb.js` |
| README explains the database split | `README.md` |
| Slot double-booking guard (returns 409) | `src/server.ts` |
| LangGraph — state, conditional routing, handoff | `src/agent.ts` |
| LangChain — prompts, structured output | `src/agent.ts` |
| RAG FAQ retrieval → human on unknown answer | Test case 7 |
| Mock data only | `SEED_DEMO_DATA=true` in `.env.example` |
| Telephony — text simulation accepted by brief | `src/exotel.ts` (optional, never dialled) |

---

## The eight test cases

All verified HTTP 200 with the expected outcome.

| # | Scenario | Status | Reason |
|---|---|---|---|
| 1 | Invalid keypad | `active` | Invalid keypad selection. |
| 2 | No answer | `no_answer` | No response; retain booking for human follow-up. |
| 3 | Confirmation retracted | `cancelled` | Customer corrected the earlier confirmation. |
| 4 | Unclear time | `handoff` | Customer intent or time is unclear. |
| 5 | Slot full | `handoff` | Requested slot is full. |
| 6 | Urgent report | `handoff` | Urgent appliance report requires immediate human review. |
| 7 | Unknown question | `handoff` | No matching FAQ answer. |
| 8 | Opt out | `opted_out` | Customer requested no further calls. |

---

## Verification status

| Check | Result |
|---|---|
| Git | clean, pushed to `main` |
| Build | `tsc && vite build` clean |
| Automated tests | **30 / 30 passing** |
| Server health | `{"status":"ok","mode":"database","documentSync":"ready"}` |
| Secrets | `.env` gitignored, absent from commit history |
| Trace links | both HTTP 200 without authentication |

---

## Before sending

1. **Fill in the full name** — required by both the brief and the HR email. Replace `Rahul [Your Last Name]` throughout, and the phone number and email placeholders in the signature.
2. **Attach the video** — `G:\assignment\docs\demo-walkthrough.mp4` (2.2 MB).
3. **Reply to the original email thread** rather than starting a new one.
