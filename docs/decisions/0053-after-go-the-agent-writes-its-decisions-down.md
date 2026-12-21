# 0053 After go the agent writes its decisions down

- **Decision:** Before `done`, the agent writes one decision record per hard-to-reverse choice and saves any research in `docs/research/` with its index line, unasked; this is a step in the flow skill, not a hook.
- **Why:** Decisions made in a conversation otherwise stay there and are asked again; a hook for it would be a rule that guesses (0028).
- **Rejected:** a Stop-time hook check; a session note for every conversation.
- **Date:** 2026-12-21
