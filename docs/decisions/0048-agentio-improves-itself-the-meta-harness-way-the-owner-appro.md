# 0048 Agentio improves itself the meta-harness way; the owner approves each self-change

- **Decision:** Self-improvement: an agent reads raw logs of many runs, proposes one change with its predicted effect; a hidden test set decides keep or revert (#144, #86, #145).; Every retro lesson states Predicts and Check, so it can be kept or dropped on evidence.; Agentio may change only its prompts and settings about itself, the owner approves each change, and it never changes its safety list, approvals, review independence, graders or hidden sets.
- **Why:** Meta-Harness found raw traces beat summaries (median 50.0 vs 34.9); stacked hand-picked tricks made a harness worse (Harbor); Agentio's flow lost to a plain prompt 1 of 5 at 36x the cost, with no proof which parts help.
- **Rejected:** An LLM judge deciding keep or revert: one judge flips 13.6% of runs on the same pair; Letting the loop edit its own grader or hidden sets; A wide survey of self-improving agents (owner picked the core papers)
- **Date:** 2026-12-18
