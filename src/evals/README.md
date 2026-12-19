# evals

Question it answers: did a change to the kit help? Every change (a skill reworded, a rule added, a role merged) is measured,
not argued.

**The kit cannot call a model.** It has no API key and no dependencies, and a headless Claude Code is not always signed in. So
the kit provides the protocol, the cases, the bookkeeping and the scoring maths. The model runs are done by fresh agents that
the orchestrating session spawns, or by a signed-in `claude -p` when one answers (`--runner claude-cli` probes first).

| | Level 1: coverage, every change | Level 2: blind full runs, before a release |
|---|---|---|
| Command | `node src/evals/check.js [--compare]` | `node src/evals/run.js plan · score-plan · report` |
| Model | none; seconds; also run by `node run-tests.js` | fresh agents; many tokens; 3 runs per side per case |
| Mechanics | scripted cases through a really installed kit: blocked with a reason id, allowed, text shown | one case (a forged review) scored by the kit itself |
| Reviewers | **coverage**: is the reviewer of that class told to look for the planted defect? | **behaviour**: did a fresh agent with that kit version find it? |
| Cost | always-loaded and per-turn characters (`src/guards/context.js`); over budget fails | the same per side, plus tool calls, blocks and wall time from each run's work log |
| Tells you | a checklist line, a guard or a budget got weaker | which kit version does the task better, or that the difference is noise |
| Cannot tell you | whether a model follows the line | anything from one run: models differ run to run |

## Level 1

- `node src/evals/check.js` runs the mechanics cases (`cases/mechanics/*.json`), the review cases (`cases/review/*.md`) and the
  cost. `--compare` says better, same or worse per case against `baseline.json` and fails on worse. `--json` for tools.
- Coverage is derived from what a reviewer receives, read from a fresh install of the kit's sources (cached by their hash), never
  from a possibly stale `.claude/`; not from a hand list either: the role whose `reviews:` names the class, the
  guides its file names in backticks, and the `review.md` prompt that names the role (only the lens's own prompt when there is
  one: a security case counts only what the security reviewer is told). Each checklist line carries an id, `[sec-input]`;
  a case lists the ids that must reach its reviewer (`caught_by`). Delete a checklist line and the score drops and names the
  case. An id no case uses is listed in `UNCOVERED.md`, with the reason. An id is defined once (two lines with one id fail, both
  named) and its line carries at least 4 words of its own (a tag left on a gutted line fails). An id in backticks is an example, not
  an item.
- Each run writes `results/<date>-<sha>.json` (not committed). `baseline.json` is committed: the scores and costs of the kit as
  merged. `--update-baseline` rewrites it, only with no flow open; the change is a visible diff in the pull request. It keeps a short hash of
  each id's line: `--compare` prints "changed — re-run Level 2 for: <cases>" when a covering line was reworded (a note, not a
  failure). A new case that is missed, or a baseline case that is gone ("removed case <id>"), fails `--compare` until the case
  is covered or the baseline is updated deliberately.
- Skill `.md` files are editable in every phase of a flow. The retro gate measures the edits a retro makes; `check.js --compare`
  (run by `node run-tests.js`) measures the rest, so an edit in build or review that weakens a reviewer fails the tests.

## Level 2

The steps for the orchestrating agent are in `SKILL.md` (installed as the skill `evals`). In short:

1. `node src/evals/run.js plan --a <ref> --b <ref|folder> --cases all --runs 3 --out <dir>`: each side is exported from git (or
   copied from the folder), installed with `install.js --home` and a throwaway HOME into its own sandbox per run, with the
   case's small project copied in. Labels X and Y are drawn per case (`--seed` fixes them); the key is `<dir>/key.json`.
2. One fresh agent per task packet (`<dir>/packets/*.md`), given only the packet.
3. `score-plan`: one scoring packet per case and pair: the task, the rubric (3 to 6 weighted yes/no checks), both results
   under their labels in random order, and a strict JSON answer. The scorer never sees a sandbox (its `.claude/` tells which kit
   ran): per run, `<dir>/scoring/work/<case>-<label>-<n>/` holds only the case project as the agent left it and its `RESULT.md`
   and `WORKLOG.md`, without `.git` or any kit file; sandbox and kit paths become `<sandbox>`, `.claude` `<kit>`, shas `<sha>`,
   and a role or skill name that only one kit has `<role>` or `<skill>`. The packet names only those copies. What cannot be
   scrubbed (a file name) makes `score-plan` refuse, naming the file. No ref, sha or side name is in it.
4. One fresh scorer per scoring packet; then `report` un-blinds: runs per side, a score per side, and a verdict.

A case with fewer than 3 valid runs on a side is reported as **not enough runs**. Run n of one side and run n of the other are
independent, so nothing is paired: **better** or **worse** only on complete separation, every valid run of one side scoring
strictly higher than every valid run of the other; otherwise **same (within noise)**. The report shows per side the run scores,
min–max and mean, and one overall line only when every case with enough runs points the same way. 3 runs per side can only show a large, consistent difference; complete separation of 3 vs 3 happens by chance about 1 time in 10 when there is no real difference — treat a single 'better' as a hint, and repeat before acting on a close call.
A scorer answer is checked strictly (the case id and pair, exactly the labels X and Y, every rubric check and no other, each `yes`
a boolean, a non-empty evidence line, a `pick`): a missing, malformed or wrong answer makes that pair's runs invalid, and the report
names each file and why under "Invalid scorer answers (re-run these)". The five seeded cases also compare a large team of role
agents with a small team plus skills: each packet's instructions come from that side's own roles and guides.
`--runner fake:<dir>` feeds canned results and scorer answers: the tests drive the whole pipeline with it, without a model.

## Flow against a plain prompt

[compare.md](compare.md): five tasks run with the flow and with one plain prompt, judged by a fresh blind agent plus hidden
tests; `node src/evals/compare.js <results.json>` gives the verdict by a fixed rule. The tasks are in `cases/compare/`.

## Three-way: Agentio, peer, plain Claude

[tri.md](tri.md): four TypeScript tasks (small, medium, large, a new program with exact answers) run once by Agentio, a peer
kit and plain Claude, scored on hidden tests, pairwise blind judges (two models, both orders), what each Agentio step added and
what its reviewers caught that the others missed. `node src/evals/tri-run.js check | run | steps | judge | catches | results |
report`. The tasks are in `cases/tri/`.

## The retro gate

`node src/evals/gate.js --since <ref>` runs Level 1 before (the skill text at the ref, or as it was when retro began; cached under
`~/.claude/flow-state/evals-cache/`) and after. A case that got worse, or a cost over budget: it names the cases, restores the
skill files that changed (only those: `.md` of skills, roles and guides), keeps the rejected text in `.flow/rejected-rule.md`,
and exits 1. It scores what the sources install, so an edit of `src/workflow/skills/flow/review.md` alone counts. A reworded line that
covers a case is allowed and listed ("Changed wording (allowed) of lines that cover: ..."). In the kit's own repo the engine runs it when the flow leaves retro, and the flow cannot leave while it fails.

## Your own cases

`agentio.config.json` → `"evals": { "casesDirs": ["evals-private/cases"] }`, then `--project <repo>` on `check.js` or
`run.js plan`. The cases stay in your project. Format, with one worked example per level: [CASES.md](CASES.md).

## Honest limits

- Coverage is not behaviour: a covered case means the reviewer is told to look, not that a model will catch it.
- Model runs differ run to run: 3 runs per side is the floor, and a difference inside the noise is reported as the same.
- The kit does not run models itself; a Level 2 result is only as good as the agents spawned for it.
- A scorer can be wrong: spot-check one answer per case against its packet. It checks claims in the neutral work copies, not in
  the sandboxes; a scorer told to open only those could still disobey, and a result that describes its own kit in words no scrub
  knows would still tell.
- The firings column reads each run's throwaway home (`<dir>/homes/<run>/`). A sub-agent run does not go through the
  sandbox's hooks, and a `claude -p` run keeps the user's home for its sign-in, so today it reads none; the work log's own
  counts (tool calls, blocks, time) are what the agent reports.
- The retro gate sees the skill files of the repo the flow runs in; a retro that edits another repo's copy is not measured.
