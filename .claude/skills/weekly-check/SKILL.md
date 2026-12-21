---
name: weekly-check
description: Reports what is new for coding agents and what this kit should change. Run when it is due, or any time asked.
applies: any task
---

# weekly-check

About once a week: what changed for coding-agent work, and what it means for THIS kit and project. `node .claude/factory/cli.js
weekly-check status` says when it is due; run it in the background (a `researcher` agent is a good fit), then report. Run it any
time the user asks.

**REPORT ONLY.** Never edit code, config or skills. It opens nothing.

## Steps

1. Read the project's decisions first: `docs/decisions/INDEX.md` (and the kit's own `docs/decisions/`). Never re-propose a
   rejected option unless new evidence says otherwise; then name the record and say what changed.
2. Read the sources in `sources.json`, in order (primary sources first). Look at what is new in the last 7 to 14 days.
3. Read the pace of the last tasks: run `node src/scripts/improve.js` (propose-only, numbers only; it reads `.agentio/log.jsonl`) and put its proposals, each with its Predicts and Check lines, in the report. A time sink that repeats may become one kit-wide proposal (a self-check line, a test split); never one that drops a review, a test or the owner's approval.
4. Check every item of `depends-on.md` against what you read: a hook event, an input field, a settings key, a frontmatter
   field, how skills and agent descriptions load, the model aliases in `team/models.json`. A change to one of those comes first.
5. Write the report (below). Then mark the run: `node .claude/factory/cli.js weekly-check done`. If the sources could not be
   read (offline, an error): `node .claude/factory/cli.js weekly-check failed` and say so in one line; it stays due.

## The report

- Every proposed change carries two lines: `Predicts:` the effect you expect, and `Check:` how it will be seen later. A proposal with no prediction is not made.

- At most 200 words, in the language of `config.language` (agentio.config.json).
- Top line: the most important thing, or "nothing new that changes anything".
- Up to 3 items, each: **what** · link · what it means for the kit · proposed change (small / medium / large) · risk if ignored.
- Nothing else: no summary of the sources, no list of what did not change.

## Files

- `sources.json`: the list to read, editable. Keep primary sources first.
- `depends-on.md`: what the kit's code reads from the platform. Edit it when the kit's hook starts reading something new.
