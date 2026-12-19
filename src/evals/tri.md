# Three-way: Agentio, a peer kit and plain Claude

Agentio costs about ten times the tokens of plain Claude. This eval asks whether it earns that: the same 4 tasks, run once by each of
three sides, scored on tests the sides never see and by blind judges. The owner's rule (19 Dec): Agentio wins only by a large, clear
margin; a tie or a small gain is a loss. The spec is [tri-spec.json](tri-spec.json), the scoring [tri.js](tri.js), the runs
[tri-run.js](tri-run.js). The two-side eval it grows from is [compare.md](compare.md).

## The sides

| Side | Loaded in its copy | First prompt |
|---|---|---|
| agentio | this checkout's kit, installed (`node install.js <copy>`) | `/flow <task>` |
| peer | a peer kit checkout's `.claude/`, `CLAUDE.md`, `AGENTS.md`, `scripts/` (and any `--peer-parts`); its rule hooks wired into the copy's `.claude/settings.local.json` (in its own threads they load from the machine's settings, which a run does not read) | the task |
| plain | nothing | the task and a fixed text: plan first, then TDD, ask no questions (`tri.js` `PLAIN_TEXT`) |

Every side runs headless on Sonnet (`claude -p`, project and local settings only, the same tool list including pnpm, tsc and
biome) in a fresh copy of its own. When a side stops and asks, a **stand-in owner** (a separate Sonnet call that knows only the task
text) answers it, or says DONE when the side reports the work finished. The same stand-in serves all three sides. A run ends at DONE,
after 10 stand-in replies, or after 60 minutes; a task with a follow-up gets 60 more minutes for it.

## The tasks (`cases/tri/<id>/`)

Invented, so no private code reaches this public repo. TypeScript run by Node's type stripping, with `tsc` (typecheck) and `biome`
(lint) from a shared template (`cases/tri/_template/`). Each folder holds `task.md` (the text every side gets, naming where code and
tests go), `rubric.md` (for the judges), `project/` (the start), `reference/` (a fix written and checked before any run), `hidden/`
(the hidden tests) and `case.json` (which hidden file goes where; a `followUp` with its own text, reference and hidden tests).

| Task | Size | What |
|---|---|---|
| `s-cart-total` | small bug fix | a cart total in floats, with the coupon applied after tax |
| `m-ledger-import` | medium feature | CSV import: quoted fields, row errors with line numbers, totals per category |
| `l-scheduler` | large feature, plus a follow-up | a project plan: cycles, critical path, schedule on N workers; then working days |
| `candy-jar` | new program, plus a follow-up | candies packed in a jar by a fixed rule: count, weight, empty space; then a new shape |

## Step by step

1. `node src/evals/tri-run.js check`: each task's hidden tests fail on the start and pass on the reference (and the follow-up's on
   the reference, then pass with the follow-up's reference). Also run by `src/evals/test/tri-cases.test.js` on a small fixture.
2. `node src/evals/tri-run.js run --out <dir> --peer <checkout> --peer-hook <its rule-hook script>`
   (`--peer-parts` adds folders to copy; default `.claude,CLAUDE.md,AGENTS.md,scripts`): one task at a time, its 3 sides at the same time. A run
   that gives no answer is tried once more; still none, or the plan's usage limit, and the runner stops before the next task
   (`<dir>/stopped.json`). A run killed at its minutes is scored on what it left. Finished runs are kept: `run` again goes on with
   the rest. `<dir>` must be outside this checkout (the sides would read its kit).
3. `steps`: the hidden tests on each snapshot of Agentio's work, taken as its flow left each phase: what each step added.
4. `judge`: every pair of sides, both orders, judged by Sonnet and by Opus, reading only the diffs of `src/` and `test/` (no side's own
   files). A pair counts for a side only when every model picks it in both orders. An answer that names no winner is asked again;
   still none, and the task's verdicts are not kept, so `judge` again redoes them (never counted as a tie). `catches` works the same.
5. `catches`: each defect Agentio's critic and reviewers wrote down (`[high]` or `[medium]`) is checked against the other sides' final
   code. Present there: a unique catch. Absent: the step only paid for Agentio's own mistake.
6. `results`, then `report`: `<dir>/results.json` and the owner's page.

## The rule

A task is won by passing more hidden tests than each other side. **Agentio wins with 3 of the 4 tasks won and the judges preferring
it over each other side** (more pairs won than lost). Anything less is a loss; a tie is a loss. The same rule is reported for peer
against plain. Tokens and minutes are shown either way. One run per side per task: one bad run can decide a task, and the page says
so.
