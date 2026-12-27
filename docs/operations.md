# Booking operations and telephone integration

## Booking workspace

The operations workspace uses PostgreSQL tables separate from the assignment's
fictional datasets. It starts empty. Add technicians, create appointments,
reschedule or cancel them. A database constraint prevents two active appointments
for the same technician, date and time. The voice guide uses browser speech
recognition and synthesis and requires an explicit save after review.

For local development, use the existing PostgreSQL connection and set
`OPERATIONS_ENABLED=true` in the local environment. Start the application and
open `/?workspace=operations`. The schema is created on startup. The supported
slots are 09:00, 11:00, 14:00 and 16:00, interpreted as India local time.

This workspace is intended for local evaluation. The existing hosted demo is
public and has no staff access controls. Do not enable operations with real
customer or staff data on that deployment. The current booking record stores
an appointment reference, technician, appliance, date and time. It does not
include customer contacts or addresses.

## Exotel

Exotel provides a limited trial, including a shared number and calls to
verified outbound numbers. It is not a permanently free telephone service.
Trial terms and eligibility can vary. See
[Exotel trial documentation](https://developer.exotel.com/docs/getting-started/trial-account)
and [pricing](https://developer.exotel.com/docs/faqs/pricing-plans).

The included `src/exotel.ts` adapter submits a call to an existing Exotel
App Bazaar flow. The CLI entry point is `npm run call -- --dial NUMBER`.
This initiates a real call and may incur charges. Only run it for a consenting
recipient after configuring the account and flow. The local environment
variables are `EXOTEL_ACCOUNT_SID`, `EXOTEL_API_KEY`, `EXOTEL_API_TOKEN`,
`EXOTEL_CALLER_ID` and `EXOTEL_FLOW_ID`. Keep their values out of source control.

The adapter has been tested against a mocked HTTP response. No telephone
calls have been placed. It does not yet bridge Exotel audio to the booking
agent. A bidirectional Voicebot/AgentStream integration, speech recognition
and synthesis, and an inbound flow are still required for a real conversational
telephone agent. Exotel may need to enable Voicebot for the account.
See the [Exotel voice bot guide](https://developer.exotel.com/docs/getting-started/quickstart-voice-bot).

## Booking actions for the voice agent

The operations API now provides five JSON actions for lookup, confirmation,
cancellation, availability and rescheduling. Their request shapes and suggested
tool descriptions are in [exotel-booking-tools.json](exotel-booking-tools.json).
All actions require `OPERATIONS_ENABLED=true`. Dates and times use India
local time. Rescheduling checks current availability and preserves the original
booking if the requested slot is unavailable.

The action endpoints have been exercised against a local PostgreSQL instance.
The public demo does not expose them. The Exotel draft has not been connected
to a hosted booking service or rolled out. A production deployment needs an
appropriate staff and caller access model before real booking data is used.
Exotel documents how to attach tested tools in its
[integration guide](https://docs.exotel.com/intelligent-voice-agents/connect-your-agent-to-your-systems-with-tools).
