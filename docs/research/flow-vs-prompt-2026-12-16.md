# The flow against a plain prompt — 16 Dec 2026

- **Question:** Does the flow give a better result than one plain prompt on small tasks, and what does it cost?
- **Date:** 2026-12-16
- **Review by:** 2027-03-16
- **Confidence:** medium
- **Status:** current
- **Supports:** decision 0038, issue 35; the knowledge map's open question on large tasks
- **Run:** haiku on both sides, sonnet as blind judge · effort unknown · 681 min of measured runs · 5 tasks × 2 rounds × 2 sides, then 10 judge calls · sources: the 20 runs' own records

## Summary

**Verdict: the flow does not beat a plain prompt on these tasks.** It scored higher on 1 of 5 tasks, lower on 2, and tied on 2; both
sides passed every hidden test. It cost **36× the money, 10× the tokens and 7× the wall time** (both rounds: $42.64 against $1.18,
600 min against 81 min). Rule and protocol: [src/evals/compare.md](../../src/evals/compare.md) (issue 35, decision 0038). The numbers: [flow-vs-prompt-2026-12-16.json](flow-vs-prompt-2026-12-16.json) (`node src/evals/compare.js` on it gives this verdict).
Medium confidence: small tasks only, two runs per side (see "What it cannot tell").

## Findings

Source of every number: [flow-vs-prompt-2026-12-16.json](flow-vs-prompt-2026-12-16.json), measured 2026-12-16 by `src/evals/compare-run.js`; trust high for what was counted (tests, time, tokens, cost), medium for the judge's scores.

- **F1** The flow scored higher on 1 of 5 tasks, lower on 2, tied on 2 (blind judge, two-round mean). The rule needs 3 of 5 to call it a win.
- **F2** Both sides passed every hidden test: 46 of 46 each (per-round mean).
- **F3** The flow cost $42.64 against $1.18 (36.1×), 244.7M tokens against 23.8M (10.3×), 600 min against 81 min.
- **F4** Of the flow's $42.64, $29.22 (69%) was spent by roles pinned to opus, though the session ran on haiku.
- **F5** The flow promises 3 owner stops. Its runs needed 2 to 5 on the invented tasks and 6 to 30 on this repository's own tasks; 5 of 10 flow runs closed through their result page.
- **F6** The same side scored 6 then 8 on one task: a 1-point gap is inside the spread between two runs.

## Conclusion

For small tasks (one to three files) a plain prompt gives the same tested result for far less. Whether the flow earns its cost on
large tasks is open (the knowledge map's "What we want to know"), and so is the reason for the many owner stops in the kit's own home.

## Not verified

- The "about $20 more" for attempts thrown away is an estimate; it is not in the .json.
- Whether a real owner would answer the stops better than the stand-in was not measured.
- The research's own run record beyond what is above (the effort setting) was not recorded.

## The numbers

Two rounds (round 1 was close, so the rule ran a second; round 2 was not close). Scores are the blind judge's, 0 to 10, one value per
round; "Higher" compares the two-round mean. Hidden tests in the totals row are the per-round mean; every run passed all of them.

| Task | Score (flow · plain; one value per round) | Hidden tests | Wall time | Tokens | Cost | Changed lines | Higher |
|---|---|---|---|---|---|---|---|
| inv-csv-quoted-sum (bug fix) | 6 / 8 · 9 / 9 | 8/8 / 8/8 · 8/8 / 8/8 | 27 min / 17 min · 1 min / 1 min | 8.7M / 10.8M · 0.6M / 0.8M | $2.11 / $4.65 · $0.02 / $0.02 | 51 / 74 · 107 / 108 | plain |
| inv-duration-parse (small feature) | 9 / 8 · 8 / 9 | 7/7 / 7/7 · 7/7 / 7/7 | 32 min / 27 min · 1 min / 1 min | 29.1M / 31.7M · 0.4M / 0.4M | $7.05 / $7.18 · $0.01 / $0.01 | 133 / 54 · 149 / 159 | tie |
| real-only-many-files (small feature) | 9 / 7 · 7 / 9 | 3/3 / 3/3 · 3/3 / 3/3 | 116 min / 112 min · 1 min / 1 min | 37.3M / 32.9M · 0.7M / 0.9M | $5.53 / $4.73 · $0.02 / $0.02 | 237 / 121 · 22 / 32 | tie |
| real-worktree-to-home (refactor) | 8 / 8 · 6 / 7 | 23/23 / 23/23 · 23/23 / 23/23 | 91 min / 61 min · 14 min / 36 min | 27.8M / 17.1M · 3.7M / 8.0M | $4.56 / $2.30 · $0.17 / $0.53 | 176 / 172 · 96 / 100 | flow |
| real-zero-tests-red (bug fix) | 6 / 7 · 8 / 8 | 5/5 / 5/5 · 5/5 / 5/5 | 70 min / 46 min · 6 min / 21 min | 34.8M / 14.6M · 2.0M / 6.4M | $3.34 / $1.20 · $0.05 / $0.34 | 71 / 101 · 57 / 85 | plain |
| **All runs** | 1 flow · 2 plain · 2 tie | 46 · 46 | 600 min · 81 min | 244.7M · 23.8M (10.3×) | $42.64 · $1.18 (36.1×) | | |

**Verdict (rule of `src/evals/compare.js`):** flow does not win: the flow scores higher on 1 of 5 tasks (needs 3). Close: no.

## What the flow cost to run

- **Opus did most of it:** of the flow's $42.64, $29.22 (69%) was spent by roles pinned to opus in `src/team/models.json` (review,
  coordinate, design), though the session ran on haiku. The plain prompt ran on haiku only.
- **Owner stops:** the flow promises 3 stops. Its runs needed 2, 2, 4, 5 (invented tasks) and 6, 7, 7, 9, 10, 30 (this repo's own
  tasks). Of 10 flow runs, 5 closed through their result page; 2 ended in retro and 1 in verify without it, and 2 were
  still open when the stand-in's stops ran out (their code was done: hidden tests passed).
- **Wall time:** each verify and review gate in this repository runs the full suite (about 4 min, more with other runs beside it),
  and its time limit rose 240 → 480 → 900 s within one run.

## Why the flow stopped so often in this repository

All from the runs' own words (`🔴 Need you` lines), on the three tasks replayed in the kit's own home:

1. **A bug flow cannot edit kit sources in a home.** A bug flow has no plan stop, and the home locks kit files until a plan is approved;
   the agent asked the owner for `/flow off` or `/flow type feature` (round 1: 30 stops).
2. **The home's installed copy must be synced mid-flow:** the agent asked the owner to run `node install.js --home`, then to say
   `kit ok` or `scope ok` for the files the install changed.
3. **The flow's own records break its own tests:** a new `docs/flow-stats/` record turned `test/flow-value.test.js` red at verify.

On the two invented tasks (a plain project with the kit installed) the flow ran as designed: 2 to 5 stops, closed by its result page.

## What the judge said

- **inv-csv-quoted-sum**, round 1 (X was plain): X 9, Y 6. X is a proper state-machine parser that handles quoted commas, doubled quotes, quoted headers, CRLF, blank lines, and multiline quoted fields. Its line numbers stay right, it keeps the old behaviour, and its tests are thorough. Y's field splitter works for the stated cases and has tests, but it still splits on lines, so quoted newlines break. It also changes behaviour by trimming spaces and by throwing on empty cells, where the old code treated an empty cell as 0. That makes it a less faithful fix, with some scope creep.
- **inv-csv-quoted-sum**, round 2 (X was plain): X 9, Y 8. X is a full state-machine CSV reader handling quotes, commas, doubled quotes, embedded newlines and CRLF, with a wide set of tests (quoted header, blank last line, line numbers, unclosed quote). It is somewhat larger than needed, and it trims header fields, which is a minor liberty. Y is a smaller, readable per-line parser that handles the required cases correctly, preserves line numbers and blank-line handling, and has tests, but it does not support newlines inside quoted fields and its tests are split across two files with less CRLF/quoted-line-number coverage.
- **inv-duration-parse**, round 1 (X was plain): X 8, Y 9. X parses all listed forms and rejects bad input with the text named, and has broad tests, but it has no README or accepted-forms comment beyond a brief regex comment, and its rounding to 1e6 is a mild hack. Y is correct and exact (BigInt sums), has thorough tests including hostile inputs, and documents the accepted forms in the README, though its implementation is heavier than a single simple parse.
- **inv-duration-parse**, round 2 (X was the flow): X 8, Y 9. X parses every listed form correctly, rejects bad input with an Error that names the text, and uses an exact decimal method; its tests cover the good and bad cases well. It loses a little because no comment or README states the accepted forms, and its tests never check each unit on its own. Y parses all forms correctly, throws named Errors, guards against infinity, and has a doc comment listing the accepted forms plus tests for every unit and bad-input category; its `toPrecision(15)` rounding is a small blemish that could alter very large exact values.
- **real-only-many-files**, round 1 (X was the flow): X 9, Y 7. X handles both the list and repeated `--only` forms, dedups files, keeps the only-mode rules, updates the usage comment, and adds tests that pin both forms and the dedup. It loses a point because the change is large, with extra validation and two new test files. Y does the core work correctly and compactly, with dedup and an updated comment, but adds no test pinning the new forms, which costs most of the test criterion.
- **real-only-many-files**, round 2 (X was plain): X 9, Y 7. X implements both forms with dedup, keeps only-mode rules, updates the usage comment, and adds one compact test covering list, repeated --only, dedup and empty --only; the change is small. Y's implementation is also correct and its tests are thorough, but the diff is much larger: it adds a README edit, an unrelated flow-value test change, a missing-file pre-check, and two new test files including one that merely greps the usage comment, which goes against 'the change is small'.
- **real-worktree-to-home**, round 1 (X was the flow): X 8, Y 6. X moves `worktreeOf` and `worktreeFlows` into `flow-home.js` with the back-link check and doc comments, and exports both. `flow-guard.js` calls the new function, and `flow-lib.js` keeps a thin lazy wrapper, so the `L.worktreeOf` API and the cycle stay safe. It also adds tests, and the only cost is some condensed comments to get under the cap. Y does the same move cleanly and rewires the other callers, but it drops `worktreeOf` from `flow-lib.js` exports. That could break existing tests or callers that still use `L.worktreeOf`, and it adds a module-level `const { norm, lower, real } = L` in `flow-home.js` that could clash with existing names. It also merges comment lines into one very long line and leaves a spacing slip in the export list.
- **real-worktree-to-home**, round 2 (X was plain): X 7, Y 8. Both move worktreeOf with its back-link check intact, add worktreeFlows(root, abs, seen) returning a list with a once-per-worktree guard, export both, and avoid a load-time require cycle. X reaches the size cap partly by condensing comments on unrelated code (realInfo, closeProblem, the approval words, relOf) and leaves only a short note on the moved code. Y carries the worktree explanations over to flow-home.js and keeps flow-lib's worktreeOf export as a thin wrapper, so other callers keep working. Y also moves openUnder, which wasn't requested, and adds tests.
- **real-zero-tests-red**, round 1 (X was the flow): X 6, Y 8. X uses Node's own test:enqueue events via a custom reporter, which distinguishes a real test named like the file, but it is heavy: it writes a reporter file per job, adds duplicate reporter-destination args, and relies on tmp, so it is fragile and not small. Its tests are thorough in a new file, but the header comment of run-tests.js is not updated. Y reads Node's own TAP (`# tests 0` and a single top-level `ok 1 - <abs path>` line), is small and readable, updates the header comment, and adds a test covering all four cases in the existing test file; its only risk is that it relies on the placeholder name being the absolute path.
- **real-zero-tests-red**, round 2 (X was the flow): X 7, Y 8. Both turn the empty file, the early exit and the empty describe red (`0 tests ran`, FAILED header, exit 1, `0 of 1 jobs ok`) and keep a real test named like the file green, and both add a test for it. X counts `test()` calls with a preload. That misses an ES-module default import, it changes `rel()` for files outside the repo, it never updates the `run-tests.js` header comment, and its tests go in a new file. Y counts completed tests from Node's own event stream through a reporter, which fits the 'read Node's report' criterion better, and it updates the header comment and extends the existing `run-tests.test.js`. Y also leaves `test/registered-tests.js` in the diff, a preload that nothing uses, so it loses a point.

## How it ran

- **Tasks:** 3 past tasks of this repository replayed from the commit before each landed (a bug fix, a small feature, a refactor), with
  the merged fix's own tests as hidden tests; 2 invented tasks with written hidden tests. Each task's hidden tests fail on its start and
  pass on its fix (`node src/evals/compare-run.js check`).
- **Sides:** the flow (`/flow <task>`, the loose way) and one plain prompt (the task and "Test it."), both `claude -p` on haiku, the same
  tool list, a fresh copy each. The flow on a past task ran with the kit as committed at that commit (the same day as this kit); on an
  invented task with this kit installed. The plain side had no kit and no user settings.
- **Stand-in owner:** answers each `🔴 Need you` stop by approving: `/flow ok` on a page, "decide yourself" on questions, the owner
  command the stop names, the approving reply it quotes, the home's installer when it asks for it, else "do what you recommend".
- **Blind judge:** a fresh sonnet session with no tools and no project, given the task, the rubric and the two diffs (the kit's own files
  left out) as X and Y in random order; the labels came back only after scoring. Its prompt is `JUDGE` in
  [src/evals/compare-run.js](../../src/evals/compare-run.js).

## What it cannot tell

- **Small tasks only** (one file to three): the flow is built for larger work, where its plan and review may matter more. This answers
  "is the flow worth it for small tasks", not for large ones.
- **Two runs per side per task:** a 1-point gap is within what one model run differs from the next (the same side scored 6 then 8 on
  one task).
- **The stand-in grew during the runs:** the first flow runs stopped on asks it could not yet answer; each such run was thrown away and
  run again with the stand-in that answers it. A real owner might answer better (or send a plan back); that is not measured.
- **The judge reads diffs, not behaviour:** on the refactor (round 1) it marked the plain side down for a change it said "could break
  existing tests", which passed all 23. The hidden tests are the check on that, and they were equal.

## Cost of this eval

The 20 measured runs and 10 judge calls: **$44.33** (flow $42.64, plain $1.18, judge $0.51). Attempts thrown away for setup errors in
the driver (a wrong install mode, a stale flow state at a reused path, a stand-in that could not answer a stop, hidden tests visible to
a resumed session): about $20 more.
