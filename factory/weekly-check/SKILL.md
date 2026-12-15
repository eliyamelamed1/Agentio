---
name: weekly-check
description: Reports what is new for coding agents and what this kit should change. Run when a hook says it is due, or any time asked.
applies: any task
---

# weekly-check

Once a week: what changed for coding-agent work, and what it means for THIS kit and project. A hook line says when it is due
(`[weekly-check] Weekly check is due`); run it in the background (a `researcher` agent is a good fit), then report. Run it any time
the user asks.

**REPORT ONLY.** Never edit code, config or skills, never open a PR. The one thing it opens is a Backlog issue from `scripts/proposals.js` (0034): the owner moves what they want to Todo.

## Steps

1. Read the project's decisions first: `docs/decisions/INDEX.md` (and the kit's own `docs/decisions/`). Never re-propose a
   rejected option unless new evidence says otherwise; then name the record and say what changed.
2. Read the sources in `sources.json`, in order (primary sources first). Look at what is new in the last 7 to 14 days.
3. Read the pace of the last flows: `.flow/history/*/PACE.md` (newest 5) and `STATE stats` of each project. A time sink that repeats across flows may become one kit-wide proposal (a self-check line, a test split); never one that drops a review, a test or a user stop.
   Then run `node scripts/proposals.js` where it exists (the Agentio repo): fixed rules over these numbers open one Backlog issue per proposal, once (a marker in the body). Put its lines in the report; when it could not open issues, the lines are the proposals.
   Then the retro log (0033): read the entries of `docs/retro/INDEX.md` newer than the last weekly check. Write its conclusions in the report: a lesson that repeats in two entries or more, and a follow-up still open. A repeating lesson that needs work becomes a Backlog issue: run `node scripts/retro-issues.js` after the entry carries its `- Issue: <title>` line, or open it as a proposal.
   Then the value of the reviews: `STATE stats --value` of each project (the engine computes the per-lens table from `docs/flow-stats`; you never type a number). Put its proposals in the report in one line each. It may propose adding depth (the evals gate decides) or lowering it; you never apply a lowering, and a lowering is the owner's call. It never proposes dropping a lens with a critical escape in the last 20 flows, and gives no conclusion under 8 flows per change type: do not draw one yourself.
4. Run this step only where `scripts/flow-reports.js` exists (the Agentio repo; in any other project skip it, say nothing). Run
   `node scripts/flow-reports.js` (needs the GitHub tool, `gh`, signed in) and put its table in the report as it is: one table of
   the flow reports of the trusted users (`docs/flow-reports/trusted.json`), split by project kind. Under 4 trusted users it says
   so and shows totals only: draw no conclusion from it. Its output is numbers and fixed words, nothing else.
   **Never open or read the texts of a report** (task, plan, decision, advice, lessons, pace changes), on GitHub or in the file
   the script writes for the owner outside the repo: a person reads those, never an agent. If the script fails, say so in one
   line and go on.
5. Check every item of `depends-on.md` against what you read: a hook event, an input field, a settings key, a frontmatter
   field, how skills and agent descriptions load, the model aliases in `team/models.json`. A change to one of those comes first.
6. Write the report (below). Then mark the run: `node .claude/factory/cli.js weekly-check done`. If the sources could not be
   read (offline, an error): `node .claude/factory/cli.js weekly-check failed` and say so in one line; it is offered again later.

## The report

- At most 200 words, in the language of `config.language` (agentio.config.json).
- Top line: the most important thing, or "nothing new that changes anything".
- Up to 3 items, each: **what** · link · what it means for the kit · proposed change (small / medium / large) · risk if ignored.
- Nothing else: no summary of the sources, no list of what did not change. The flow-reports table (step 4) is the one exception: it
  goes under the items, not counted in the 200 words.

## Files

- `sources.json`: the list to read, editable. Keep primary sources first.
- `depends-on.md`: what the kit's code reads from the platform. A test keeps it in step with the code.
