# Repair Visit Voice Agent — Project Plan

## Goal
Deliver a reproducible, free-to-run assignment demo for 10 mock visits, 3 technicians and 4 waiting customers. Use a text call simulator as permitted by the brief. Keep real telephony outside the initial release.

## Requirements

### Functional
- Calling agent offers 1 confirm, 2 cancel, 3 reschedule. Record each choice, invalid key, no answer and subsequent corrections. Stop contact after an opt-out.
- Detail agent collects appliance problem, landmark and preferred time in Hindi or English. Return validated JSON with missing fields explicitly null. Ask for clarification or hand off when ambiguous.
- Decision agent produces tomorrow's schedule, fills eligible vacancies from the waiting list, records a one-line reason for every outcome and routes urgent or unclear cases to a human.
- FAQ retrieval answers only from a small authored FAQ and price list. Unknown repair costs go to a human.
- LangGraph connects the three agents using shared state, conditional routes and a human handoff. LangChain handles prompts, model calls and structured output.
- PostgreSQL stores customers, visits, technicians, waiting list, responses and final schedule. MongoDB stores transcripts, extracted JSON and decision logs.
- Provide a SQL schedule query and MongoDB query for human handoffs. Prevent duplicate technician slots at the database level.

### Delivery
- README with setup, architecture, database rationale, demo commands and review notes.
- Eight scenario results, ten Hindi/English input-output JSONL examples, a flow diagram and one-page integration design.
- Three-minute demo script and recording. Capture one successful and one failed LangSmith trace when an account is available.

## Proposed stack
- TypeScript as the primary language, on a current compatible Node.js LTS release. Pin versions after dependency verification and commit the lockfile.
- LangGraph.js and LangChain.js for graph orchestration and model calls, with Zod for structured output validation.
- Fastify for the local API and a lightweight React interface for the demo.
- PostgreSQL and MongoDB via local Docker Compose. Use the PostgreSQL Node driver for relational access and the MongoDB Node driver for documents.
- Local Ollama model through LangChain for optional model-backed extraction. Provide a deterministic offline simulator for repeatable tests and machines without a model. Use local TF-IDF retrieval over the FAQ for zero API cost.
- Vitest for tests. LangSmith is optional for local execution. Its hosted traces require an account and are subject to current free-tier limits. No paid calls by default.
## Architecture
Text call simulator → calling node → conditional routing → detail node or FAQ node → decision node → scheduled / cancelled / waiting-list fill / human handoff.
PostgreSQL owns schedule state. MongoDB holds conversation evidence and decision logs. LangSmith receives mock traces only when explicitly enabled.

## Data and scheduling
- Use fixed mock identifiers and a configurable demo date with an explicit timezone.
- Define discrete, non-overlapping time slots and a unique database constraint on technician and slot for active bookings. Perform allocation in a transaction and handle conflicts by trying another eligible slot or handing off.
- A cancellation frees a slot only after the current booking is changed. A reschedule preserves the existing booking until a replacement is committed or a human resolves it.
- Use idempotent event identifiers for repeated responses. Keep documents linked to relational visit IDs.
- Explain relational consistency for scheduling and flexible document structure for transcripts.

## Test matrix
1. Key 7: reprompt with bounded retries and save the invalid response.
2. No answer: save outcome and route according to a documented follow-up policy.
3. Confirm then retract: honor the latest statement and release or review the booking.
4. After lunch, maybe: request clarification and hand off if unresolved.
5. Full requested slot: offer available alternatives or hand off without double booking.
6. Burning smell: stop routine scheduling and hand off urgently.
7. Unknown repair cost: state the FAQ does not establish a price and hand off.
8. Do not call again: record opt-out and stop further contact.
Add tests for bilingual extraction, malformed model output, concurrent allocation and duplicate events.

## Integration design
One page showing a booking platform, event receiver, agent service, PostgreSQL, MongoDB and human queue. Describe proposed visit import, response and schedule APIs, booking-change webhooks, event deduplication, retry limits, failed-event review and reconciliation. This design is illustrative and uses mock data.

## Free operation and boundaries
Run locally without paid API keys, phone calls or cloud hosting. Local model downloads require disk space and hardware. Docker and database images may require internet access on first setup. Hosted LangSmith traces require a user-owned account and may have usage limits. A local trace export is useful for debugging but does not replace the requested hosted traces. Production hosting and real telephony are outside the zero-cost guarantee. Use mock data throughout.

## Milestones
Day 1 morning: scaffold, dependency lock, database schemas, seed data and scheduling rules.
Day 1 afternoon: graph, bilingual extraction, FAQ retrieval and handoff.
Day 2 morning: scenario tests, database integration and concurrency checks, demo interface.
Day 2 afternoon: README, diagram, integration page, JSONL, trace capture if credentials are available, and three-minute recording.

## Acceptance
A fresh local setup can seed both databases and run the demo. All eight cases have observable results and reasons. No technician slot is allocated twice. The README explains the workflow and data choices. Submission includes the requested supporting artifacts, with any account-dependent items clearly identified.


## Hosted demo plan
The deliverable will include a public browser demo URL once the user-owned hosting accounts are connected and deployment succeeds. Keep the local Docker Compose setup as a fallback.

### Zero-cost target
- Host the Fastify API and built React interface together on a Render Free web service.
- Use Neon Free for PostgreSQL and MongoDB Atlas M0 for documents. Verify availability and current quotas in the account before deployment. Do not enable paid upgrades or overages without approval.
- Use mock scenarios and a deterministic extraction mode on the hosted demo. Local Ollama remains available for model-backed demonstrations. A public hosted model would require separate compute or a provider and is not guaranteed free.
- Enable LangSmith tracing only with a user-owned key and an available free allowance. Capture the required successful and failed traces using mock data.

### Demo experience
- Show the 10 visits, three technicians, waiting list and tomorrow's schedule.
- Let a reviewer run each of the eight scenarios and inspect the agent steps, extracted JSON, FAQ source and decision reason.
- Show human handoffs, opt-outs and the resulting schedule. Provide a reset for the shared mock demo that cannot affect any real booking.
- Include a clear notice that this is a text simulation using mock data. Avoid collecting real customer information.

### Deployment and verification
1. Build and test the TypeScript application and database migrations locally.
2. Prepare a Render deployment manifest, environment variable template and setup guide. Keep account credentials in the hosting provider's environment settings.
3. Create the free database projects in user-owned accounts and initialize mock data.
4. Deploy the application, verify the public URL, and exercise all eight scenarios against the hosted databases.
5. Record the three-minute demo and capture two LangSmith traces. Add the live URL and any cold-start guidance to the README.

### Hosting limitations
Render Free services can sleep after inactivity and may take about a minute to start. Free plans have usage limits and can change. A public demo requires internet access and persistent hosted databases. Local services remain available for the review if a free quota is exhausted. No paid service will be enabled by default.

### References
- https://render.com/docs/free
- https://neon.com/docs/introduction/plans
- https://www.mongodb.com/docs/atlas/reference/free-shared-limitations

## Architecture document
See [Voice AI Agent Architecture](VOICE_AGENT_ARCHITECTURE.md) for the component, conversation, graph and deployment diagrams. The hosted baseline uses text and keypad simulation, with optional browser speech and a future telephony adapter.
