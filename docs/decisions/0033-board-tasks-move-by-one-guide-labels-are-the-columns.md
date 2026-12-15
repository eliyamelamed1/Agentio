# 0033 Board tasks move by one written guide; the column label moves the card

- **Decision:** How the agent takes and moves board tasks is written once in `workflow/skills/flow/BOARD.md`: the columns Todo → Task enrichment → Approved (task) → In progress → Approved (Result) → Staging → Production, the interview and the "Enriched plan" comment (split over 60 minutes or 400 lines), the next approved task taken in board order and built alone as stacked pull requests, merged green bottom first. Every visual change is shown to the owner first as a before/after page (phone and desktop, several directions) published as an artifact, before it is built. The flow skill and the knowledge map point to the guide; the issue label is the column and the board Action keeps them in step.
- **Why:** The steps were said in chat each time and applied by hand; written once, every session follows the same ones.
- **Rejected:** A separate always-loaded skill for the board: over the context budget, and it is read only for board tasks.; Moving cards by hand on the board: the label and the Action already keep the column, and GraphQL is not reachable from every session.
- **Date:** 2026-12-15
