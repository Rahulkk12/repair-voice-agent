# Booking platform integration

```mermaid
flowchart LR
  B[Existing booking platform] -->|Visit import| A[Agent service]
  B -->|Booking-change webhook| A
  A --> G[Voice workflow]
  G --> P[(PostgreSQL schedule)]
  G --> M[(MongoDB transcripts)]
  P -->|Schedule update event| B
  G --> H[Human review queue]
```

## Proposed interfaces

- GET /visits?date=YYYY-MM-DD supplies booked visits and technician availability.
- POST /agent-events accepts a call ID, event ID, timestamp, input type and transcript or keypad value.
- POST /booking-events receives booking changes with an event ID and booking version.
- POST /schedule-updates returns the visit, technician, slot, decision reason and expected booking version.

These are proposed booking-platform contracts. The demo implements its own simulated session API.

## Data ownership

The booking platform remains the source of truth for real bookings. The agent stores conversation evidence and proposed decisions. The platform must accept a versioned allocation before the agent announces a real booking confirmation.

## Failure handling

Deduplicate events by ID. Retry transient delivery failures with bounded delays. Route exhausted retries, stale booking versions and conflicting slots to a human. Reconcile pending updates against the platform before retrying. Preserve the original booking while a reschedule is unresolved.

Real calling requires a provider adapter for call initiation, keypad events, audio transcription, response playback and call termination. Confirm provider consent requirements before enabling real calls. The assignment demo uses fictional data and never initiates telephone calls.
