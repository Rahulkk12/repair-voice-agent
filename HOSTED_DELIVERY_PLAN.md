# Hosted Voice AI Agent — Delivery Plan

## 1. Goal
Deliver a publicly accessible, product-style repair visit operations demo with a browser dashboard, persistent databases, a working three-agent workflow and documented deployment. The assignment uses fictional customers only. The initial release is a text/keypad simulation with optional browser speech. Real telephone calls and real customer bookings require separate integrations and approval.

## 2. Scope and success
- Public HTTPS demo URL usable without installing anything.
- Dashboard shows 10 tomorrow visits, 3 technicians, 4 waiting customers, schedule, conversation and human-review queue.
- Reviewers can run all eight assignment cases and inspect agent steps, extracted Hindi/English JSON, FAQ evidence and decision reasons.
- Calling agent handles keypad, correction, no answer, invalid input and opt-out.
- Detail agent extracts appliance problem, landmark and preferred slot. Missing or ambiguous information triggers clarification or review.
- Decision agent schedules eligible visits, fills released slots from the waiting list and routes urgent or unclear cases to a person.
- PostgreSQL owns bookings and prevents duplicate technician slots. MongoDB stores transcripts, extracted JSON and decision logs.
- LangGraph controls the workflow. LangChain supplies prompt/model integration and Zod validates structured output. FAQ retrieval uses an authored local knowledge base.
- Provide a README, setup and deployment guide, flow diagram, one-page integration design, SQL and MongoDB queries, 10 JSONL samples, test results, a three-minute video and two LangSmith traces.

## 3. Proposed architecture
Browser → React/TypeScript → Fastify API → LangGraph calling / detail / decision nodes.
The graph uses FAQ retrieval and a human handoff route. PostgreSQL stores relational data and booking transactions. MongoDB stores conversation evidence. A durable pending-write mechanism reconciles document writes after relational commits. LangSmith tracing is enabled only for approved mock runs.

## 4. Hosting and cost
- Render Free web service hosts the API and built dashboard together.
- Neon Free provides PostgreSQL. MongoDB Atlas M0 provides document storage.
- Verify account eligibility, quotas and spend settings before deployment. Free plans can change and may sleep or suspend after limits.
- Hosted baseline uses deterministic bilingual parsing and retrieval. Optional local Ollama provides model-backed extraction for review. A hosted LLM or real telephony is not guaranteed free.
- Browser speech is optional and depends on browser support and its speech provider. Text/keypad remains available.
- Hosted accounts, database connection details and LangSmith credentials must be supplied or connected by the owner. Do not enable paid services without approval.

## 5. Milestones

### A — Foundation
Complete TypeScript build, API, React dashboard shell, configuration and reproducible dependency lockfile. Confirm a clean production build.

### B — Agent workflow
Complete graph routing, bilingual extraction, FAQ grounding, bounded clarification and human handoff. Handle corrections and opt-outs across turns. Exercise the local model adapter separately.

### C — Persistence
Create migrations and mock seed data. Add transactional allocation, unique active slot constraints, idempotent events and MongoDB document persistence with reconciliation. Isolate each reviewer’s demo session.

### D — Product experience
Build the dashboard, scenario runner, interactive call simulator, optional speech adapter, decision timeline, JSON viewer, schedule and handoff views. Add loading, empty and failure states.

### E — Verification
Test all eight cases, successful booking, cancellation and waiting-list promotion, concurrent allocation, repeated events, bilingual extraction and database failure recovery. Verify data in both databases and record results.

### F — Public deployment
Prepare the hosting manifest and environment template. Connect owner-controlled free database projects and deploy the web service. Run migrations and seed fictional data. Verify the public URL and all eight scenarios against hosted storage. Record any free-tier limitations.

### G — Submission
Finish README, architecture and integration page, example queries and JSONL. Record the three-minute walkthrough. Capture one successful and one failed LangSmith trace if an account is available. Verify links and prepare review notes.

## 6. Integration design
Describe a future booking platform adapter with visit import, session events, schedule updates and booking-change webhooks. Include event IDs, retries, failed-event review and reconciliation. Real calls and real bookings stay disabled in the demo.

## 7. Launch acceptance
- A reviewer can open the public URL and complete each scenario without local setup.
- The deployed application persists data in both databases and never assigns the same technician slot twice.
- Urgent and unknown cases reach human review. Opt-outs stop further simulated contact.
- The schedule and decision reasons match stored outcomes.
- The submission includes all required artifacts or explicitly identifies account-dependent items still pending.
- This is a public assignment demo. Real customer operations require additional operational, legal and provider work.

## 8. Current status
Planning and architecture documents exist. A partial TypeScript scaffold and initial graph code were started before this planning review. The application, persistence, dashboard, tests and deployment are incomplete. No public URL or hosted traces have been created.

## 9. References
- https://docs.langchain.com/oss/javascript/langgraph/overview
- https://docs.langchain.com/oss/javascript/langchain/structured-output
- https://render.com/docs/free
- https://neon.com/docs/introduction/plans
- https://www.mongodb.com/docs/atlas/reference/free-shared-limitations
