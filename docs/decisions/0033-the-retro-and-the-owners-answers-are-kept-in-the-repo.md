# 0033 The retro and the owner's answers are kept in the repo, and lessons that need work become board issues

- **Decision:** When a flow records its decision, the engine copies `.flow/RETRO.md` to `docs/retro/<date>-<task>.md` (beside the decisions folder) and rebuilds `docs/retro/INDEX.md`; a flow cannot leave retro without it. A lesson line `- Issue: <title>` is opened as a Backlog issue by `node scripts/retro-issues.js`, which writes `(#N)` after the line so it is opened once. The pull request that closes an issue carries `docs/retro/issues/<n>.md` (`node scripts/issue-notes.js <n>`): the issue and the comments with the owner's answers and the plan.
- **Why:** `.flow/` is never committed and issue comments live only on GitHub, so lessons and the owner's reasons were lost between sessions; the owner wants everything that explains a decision in the repo.
- **Rejected:** Writing the retro only into LESSONS.md: one line each, no context, and outside the project.; Opening issues from the engine during retro: the network inside a gate, and nothing to undo when it fails half way.; A GitHub Action that commits issue notes on close: main takes no direct commits.
- **Date:** 2026-12-15
