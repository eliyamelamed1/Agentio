# 0037 A plan over 60 minutes or 400 lines splits into stacked parts

- **Decision:** The plan gives `estimate` (minutes) and `lines` (changed lines). Over 60 min or 400 lines, `PAGE plan` refuses it until the agent splits it into `parts` (title, tasks, estimate, lines; each at most 60 / 400; every task in one part; no task needs a later part). The page shows the parts as a stack of pull requests: part 1 on main, part N on part N-1. A research plan ships no pull request and is never too big. The develop branch for a Staging column is dropped: develop is main.
- **Why:** Big tasks make big pull requests that are slow to check and hard to review (issue 32). The owner set the limits. The agent splits; the engine only enforces, so the split follows the work, not a line count.
- **Rejected:** The engine splitting by itself: it cannot know where the work divides.; Estimating lines from the code: a guess dressed as a measure.; A develop branch feeding a Staging column: the owner set develop to main.
- **Date:** 2026-12-15
