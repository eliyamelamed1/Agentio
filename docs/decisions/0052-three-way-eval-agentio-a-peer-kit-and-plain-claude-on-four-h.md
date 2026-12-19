# 0052 Three-way eval: Agentio, a peer kit and plain Claude on four hidden-test tasks

- **Decision:** Agentio, a peer workflow kit and plain Claude (plan, then TDD) each run once on Sonnet on 4 invented TypeScript tasks, scored on hidden tests no side sees.; Agentio wins only with 3 of 4 tasks won and both blind judges (pairs, both orders) preferring it over each other side; a tie or small gain is a loss.; The peer kit is never named in the repo (runtime options); a timed-out or unreadable model answer is redone or scored as is, never a tie.
- **Why:** The earlier flow-against-prompt eval (5 tasks, 1 win) could not say whether Agentio's ~10x token cost buys better code; the owner wants a clear yes or no on fixed rules, within one subscription.
- **Rejected:** 3 runs per side per task (too costly on the owner's plan; the page warns one bad run can decide a task); Tasks taken from a private repo (the repo is public); One judge model in one order (judges flip with order)
- **Date:** 2026-12-19
