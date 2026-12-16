# 0041 The plan is saved in the issue as soon as the interview is answered; only the owner moves a task to Approved (task)

- **Decision:** When the owner has answered a task's interview, the agent writes the enriched plan into the issue at once (the `Enriched plan` comment, kept current when the plan changes) and stops with the label `Task enrichment`. Only the owner sets `Approved (task)`; building starts only after it. The agent never sets that label.
- **Why:** The plan used to live in the chat and the agent moved the card itself, so a plan could be built before the owner agreed and the issue did not show what was agreed. The owner asked that the plan be kept in the issue and that work start only on his approval.
- **Rejected:** The agent setting `Approved (task)` after writing the plan (the owner's approval would be a formality); keeping the plan only on the plan page (the page is not kept).
- **Date:** 2026-12-16
