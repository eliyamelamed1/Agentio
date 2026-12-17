# 0045 Merged to develop is Staging; Approved (Result) holds only what is not merged yet

- **Decision:** A card whose work is merged into develop sits in Staging; the board Action moves a closed, completed issue there. Approved (Result) holds only a built result that is not merged yet. Every task the agent takes runs in Auto mode through the flow and goes straight to Staging, with no stop for the owner's approval.
- **Why:** The owner's words, 17 Dec: develop is staging, so what is merged there is on staging; a column for merged work that waits to be "approved" showed a state that does not exist; the owner trusts the agent to ship to staging and checks there.
- **Rejected:** Merged cards waiting in Approved (Result) for the owner to move them (20 cards piled up there); A per-task mode question for tasks the agent takes (the owner gave Auto for all of them)
- **Date:** 2026-12-17
