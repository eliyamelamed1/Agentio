# 0030 The plan page groups tasks into waves that run at the same time

- **Decision:** A plan task lists the tasks it waits for in `needs` (the field it already had); the plan page computes waves: a task goes in the first wave after everything it needs where no task shares a file with it (a folder entry shares every file under it), shows "What runs at the same time" and the wave on each ticket, then one check of all the pieces (verify). A `needs` naming an unknown task or itself, or a circle of needs, refuses the page. The flow builds a wave's tasks side by side, one builder each in its own worktree, and merges them one at a time.
- **Why:** Side tasks waited on each other although they touched different files (issue 41). The waves come from the files the guard already enforces, so the owner sees what runs in parallel before approving, without a second list to keep true.
- **Rejected:** A wave number written by the planner: it can disagree with the files.; A new `dependsOn` field: `needs` already existed and was checked.; Starting the sessions automatically: out of scope for now.
- **Date:** 2026-12-15
