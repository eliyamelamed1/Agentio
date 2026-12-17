# 0041 Auto mode: per-task Plan or Auto pick; Auto self-approves and ships to develop

- **Decision:** Each task needs the user's own pick, Plan or Auto, no default: the last "Mode: x" of their answer, or typed flow auto / flow plan. A relay never counts.; Auto: every step runs; auto-ok needs a strong-mode critic, GREEN run, passed strong review, the project as reviewed, nothing user-only parked; else 2 retries, then auto-stop.; Auto ships to develop (never main) with auto-merge and docs/flow-runs/<id>/; the owner releases to main. Plan mode and Approved (Result) are unchanged.
- **Why:** The owner wants board tasks to run from the interview to Staging without waiting, still choosing per task, and never shipping unreviewed or failing work.
- **Rejected:** A default mode (the owner wants a required pick every task); Skipping the critic or tests in Auto mode; Auto mode merging to main (production stays the owner's release)
- **Date:** 2026-12-17
