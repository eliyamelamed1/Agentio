# The plan: Agentio = /flow + the zbite kit

Approved by the owner on 2026-12-04.

- `plan.html`: the plan page (open it in a browser).
- `plan.json`: the same plan as data: the spec, what it delivers, 10 tickets with tests, files, model and what each covers.
- `DECISIONS.md`: every decision so far, with who made it.

How the work runs: one ticket at a time, in order T1 to T10. Each ticket is its own PR, stacked on the one before
(9 in this repo, the last one in zbite). Each ticket runs its own /flow: tests first, build, verify, review by an
agent that did not write the code, then the PR. A PR merges when tests pass and the review agent approves.
