db.conversations.find(
  { runId: "<demo-run-uuid>", handoff: true },
  { visitId: 1, status: 1, reason: 1, details: 1, turns: 1 }
)
