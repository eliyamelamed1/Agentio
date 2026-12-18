# 0046 STATE ship refreshes and commits the installed copy (.claude/) itself, after the close

- **Decision:** In a home, STATE ship runs install.js --home after the close, commits .claude/ alone, then runs its checks and pushes: the pull request opens green, no install by hand.; Refused while any flow is open in the home, its projects or worktrees, and on a first ship when files outside .claude/ changed since the last green check.; Part N of a split plan first takes part N-1's branch; a change outside .claude/ only part N-1 has refuses the ship and undoes the merge.
- **Why:** Every pull request of a home task opened red ('committed .claude/ matches the sources') until a hand install after the close, and lower parts of a split task never got it (issues 107, 138). After the close no flow runs on the copy, so the engine may rewrite it.
- **Rejected:** A separate refresh command after the close: still a step the agent can forget.; Committing a fresh copy mid-task while the running copy stays old: two copies differ for hours.; Each part refreshing alone: the parts clash in .claude/ when the lower one merges.
- **Date:** 2026-12-18
