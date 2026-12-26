# Voice AI Agent Architecture

## Components

```mermaid
flowchart LR
  B[Browser keypad / text / optional speech] --> U[React dashboard]
  U --> A[Fastify API]
  A --> G[LangGraph workflow]
  G --> P[(PostgreSQL)]
  P --> O[Document outbox]
  O --> M[(MongoDB)]
  G -. optional traces .-> L[LangSmith]
  G -. optional model .-> LLM[Ollama or Groq]
```

The API loads a session and locks its workspace in PostgreSQL while applying an event. LangGraph returns the next conversational state. The decision allocator updates the schedule and writes the response and document outbox in the same transaction. MongoDB receives revisioned conversation documents after commit.

## Graph

```mermaid
flowchart TD
  S[Input event] --> C[Calling agent]
  C -->|confirmation or reschedule| D[Ask for details]
  C -->|detail reply| E[Detail agent]
  C -->|question| R[FAQ retrieval]
  C -->|cancel / invalid / no answer / opt out| J[Decision agent]
  D --> J
  E --> J
  R --> J
  J -->|unclear / urgent / unknown / failure| H[Human handoff]
  J -->|schedule / cancel / active| F[Return state]
  H --> F
  F --> T[Transactional allocation and response record]
```

The calling agent classifies input and records corrections. The detail agent uses LangChain prompts and Zod validation. The default extractor is deterministic. Optional model adapters use Ollama or Groq. Failed extraction goes to human review. The decision agent routes known outcomes and the allocator checks actual slot availability.

FAQ entries are authored in src/agent.ts. Retrieval uses TF-IDF cosine similarity with curated phrase eligibility. Unknown repair prices go to a person. No unsupported price is generated.

## Voice path

```mermaid
flowchart LR
  M[Optional microphone] --> R[Browser speech recognition]
  R --> T[Editable transcript]
  K[Keypad or typed text] --> T
  T --> A[Session event API]
  A --> P[Response text]
  P --> S[Optional speech synthesis]
```

Speech support depends on the browser and may use a vendor service. The reviewer can edit recognized text before submitting it. A future telephony adapter can normalize provider call events to the same session interface.

## Data and scheduling

- PostgreSQL owns visits, customers, technicians, waiting positions, schedules and event records.
- Each workspace has fixed, non-overlapping time slots. The unique run/technician/slot constraint prevents duplicate bookings.
- A cancellation releases its slot and promotes the first waiting customer. A reschedule retains the original booking if no replacement is available.
- MongoDB stores conversation snapshots and revision events. The outbox retries pending writes. An older revision cannot replace a newer snapshot.
- Opt-out stops subsequent calls to that mock customer. It preserves the existing booking for review.

## Deployment

```mermaid
flowchart LR
  B[Public browser] --> R[Render Free web service]
  R --> N[Neon PostgreSQL]
  R --> M[MongoDB Atlas M0]
  R -. optional .-> L[LangSmith]
  R -. optional .-> G[Groq model]
```

Free tiers have limits. The hosted baseline uses deterministic extraction. A model-backed hosted demo requires an eligible provider account. Real telephony is outside this release.
