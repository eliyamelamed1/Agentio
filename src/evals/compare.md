# Compare: does the flow beat a plain prompt?

Nobody had measured whether the flow does better work than one plain prompt. Without that number every rule and step is argued,
not measured. This eval runs five tasks both ways and lets a fresh, blind agent judge, plus hidden tests. It reuses the blind A/B
design of [ablation.md](ablation.md); the sides and tasks are in [compare-spec.json](compare-spec.json).

## The two sides

- **A, the flow.** The loose way; the prompt is `/flow <task>`. An invented task: the kit installed in the task's copy
  (`node install.js <copy>`). A past task of this repository: the kit as committed at that commit, untouched (that task ran in the
  kit's own home, where the installed copy is built from the repo's sources; today's kit over older sources breaks the home).
  Every `🔴 Need you` stop is answered by a stand-in owner that approves and grants every ask, so no person is needed: `/flow ok` on a
  page, "decide yourself" on questions, the owner command or quoted reply the stop names (the approving one), the home's installer
  when it asks the owner to run it, else "do what you recommend". At most 10 stops; then the run ends where it is.
- **B, a plain prompt.** The same copy without `.claude/` and `agentio.config.json`, run with project and local settings only (no
  user hooks or skills). The prompt is the task text and "Test it."

Both run headless (`claude -p`), on the same model (`models.run`, the smallest that does the task), with the same tool list, in a
fresh copy of their own. Neither sees the hidden tests or the rubric.

## The tasks (`cases/compare/<id>/`)

Three real past tasks of this repository, replayed from the commit before they landed (a bug fix, a small feature, a refactor),
and two small invented ones. Each folder holds:

| File | What |
|---|---|
| `task.md` | the task text both sides get, word for word |
| `case.json` | the start: `{ "commit": "<sha>" }` (a real task) or `{ "project": "project" }` (an invented one, the folder beside it); `hidden`: the hidden test files and where they go |
| `rubric.md` | what the judge scores, 0 to 10 |
| `hidden/` | the hidden tests: they fail on the start and pass on the real merged fix (real tasks) or a reference fix (invented ones) |

## One run, step by step

`node src/evals/compare-run.js check` proves each task's hidden tests fail on its start and pass on its fix; `run`, `judge` and
`results` (all with `--out <scratch dir>`) do the steps below and write `results.json` with the verdict. They call a signed-in
`claude -p`, so no test runs them.

1. Copy the start into a fresh folder and make it a git repository with one commit. Side A: install the kit and commit it.
2. Run the side's prompt with `claude -p --output-format json`. While the flow waits for its owner, the stand-in answers in the same
   session (`--resume`). A resumed call reports the session's totals, so the run's tokens and cost are its last call's. Each run gets
   a fresh folder name: the flow keeps its state outside the repo, by path.
3. The work: `git diff` against the start, without the kit's own files (`.claude/`, `.flow/`, `agentio.config.json`, flow records).
   `lines` is its changed lines.
4. The hidden tests, and the start's own versions of the test files a task names, run in a copy of the work (never in the run's
   repo, which a resumed session could read). `testsPassed` / `testsTotal`.

## The blind judge

A fresh agent (`models.judge`) per task gets the task text, the rubric and the two diffs, labelled X and Y in an order drawn at
random. No side name, no kit file, no work log. It answers `{ "X": 0-10, "Y": 0-10, "why": "..." }`. The labels come back only after
scoring. Its prompt is in the report.

## The rule

`node src/evals/compare.js <results.json>` gives the verdict and its reasons. **The flow wins if it scores higher on at least 3 of 5
tasks and passes at least as many hidden tests.** It also states the token ratio (flow / plain), whatever the verdict. When the
result is close (a task decided by a point or less would flip it), a second round runs one more time per side on every task; the
runs are averaged.

## What it cannot tell

Judge at least 10 runs, with the order of X and Y swapped on half of them, and report how often the verdict flips (13.6% in the 12-18 measurement, docs/meta-harness-2026-12-18.md). One or two runs per side per task is a small sample: a model differs run to run, so a 3–2 result is a hint, not proof. The tasks are small
(the flow is built for larger work, where its plan and review should matter more). The stand-in owner always approves: a real owner
who sends a plan back is not measured. The first result: [docs/flow-vs-prompt-2026-12-16.md](../../docs/flow-vs-prompt-2026-12-16.md). The judge sees only the diff, not how the work went.
