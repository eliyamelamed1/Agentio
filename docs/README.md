# Knowledge map: start here

The project's knowledge in one place: what was decided and why, what we know (measured, with its source), and what we still want to know. An agent reads this at the start of every task (`STATE start` points to it) and adds to it after retro (below).

## Vision

What the owner wants long term. Every plan is checked against it; a plan that goes against a line says so and why (`spec.against`). `STATE start` prints these lines.

- Tests must not hold up development: local runs are the task's own tests; GitHub runs everything (0026).
- Few rules, only where damage cannot be undone; the rest are recorded, not blocked (0024, 0028).
- Agents interview the owner first, then work alone to the end (0022).
- A product question mid-work: the agent decides from this map and the vision, and writes it in the pull request.
- Small stacked pull requests; GitHub's required checks are the gate; merge when green (0027).
- A task over 60 min or 400 changed lines splits into stacked pull requests (0037).
- Everything that explains a decision ends up in the repo: retros, the owner's answers, the plans (0033).
- Every visual change is shown to the owner first: a before/after page (phone and desktop), several directions, published as an artifact, before it is built (0036).
- Tests live per top folder; measure before deciding: a rule or test stays when its numbers help (0020, 0029).

Source: the owner's answers in the comments of issues 29 to 42 (15 Dec), and this session's decisions.

## Read first

1. [README.md](../README.md): what the kit is, the flow in one minute, install.
2. [GLOSSARY.md](../GLOSSARY.md): the project's words, one line each. Use these words, not the ones it says to avoid.
3. [docs/decisions/INDEX.md](decisions/INDEX.md): every decision, one line each. Never ask again what is decided there.
4. The README of the folder the task touches (table below).

## Where things live

| What | Where |
|---|---|
| The repo's layout: all kit code under `src/` (one folder per part, each with its own `test/`); the root keeps the config, `README.md`, `LICENSE`, `docs/`, the shared `test/`, `projects/`, `install.js` and `run-tests.js` (0039) | [README.md](../README.md), `src/`, `modules.json` |
| The project's words, one line each, and the words to avoid | [GLOSSARY.md](../GLOSSARY.md) |
| Decisions: one file each, `NNNN-name.md`, four lines (Decision, Why, Rejected, Date) | [docs/decisions/](decisions/README.md); the index is generated (`node src/scripts/decisions.js --write`) |
| The flow: phases, rules, the two ways | [src/workflow/README.md](../src/workflow/README.md), `src/workflow/skills/flow/SKILL.md` |
| Board tasks: the columns, the interview, the enriched plan, who takes the next one, stacked pull requests | [src/workflow/skills/flow/BOARD.md](../src/workflow/skills/flow/BOARD.md) (0036) |
| Rules that block or record (guards) and how to switch one off | [src/guards/README.md](../src/guards/README.md) |
| The agents and who may review what | [src/team/README.md](../src/team/README.md), [src/team/INDEPENDENCE.md](../src/team/INDEPENDENCE.md), [src/team/MODELS.md](../src/team/MODELS.md) |
| How-to guides (testing, git, style ...) | [src/guides/INDEX.md](../src/guides/INDEX.md) |
| Factory (cards, risk tiers) | [src/factory/README.md](../src/factory/README.md) |
| Evals (cases, how skill text is scored) | [src/evals/README.md](../src/evals/README.md), [src/evals/CASES.md](../src/evals/CASES.md) |
| Third-party skills and their licenses | [src/vendor/README.md](../src/vendor/README.md) |
| The guide page and overview (generated) | `docs/guide.html`, `docs/overview.html`: `node src/scripts/guide.js` |
| Retro log: each flow's lessons, what it measured, what it left open; the owner's answers per issue | [docs/retro/](retro/INDEX.md), `docs/retro/issues/<n>.md` (`node src/scripts/issue-notes.js <n>` in the pull request that closes it) |
| Weekly retro reviews: conclusions over the retro entries, lessons turned into issues | `docs/retro/reviews/<date>.md` (`node src/scripts/retro-review.js`, run by the weekly check) |
| Research: one main document per topic (question, findings with sources, what is not verified, a review date); read the index before researching | [docs/research/](research/INDEX.md), format in [research/README.md](research/README.md); the index is generated (`node src/scripts/research.js --write`), overdue ones: `--overdue` |
| Flow stats and measurements | `docs/flow-stats/`, [hooks-effectiveness-2026-12-14.md](research/hooks-effectiveness-2026-12-14.md), [flow-vs-prompt-2026-12-16.md](research/flow-vs-prompt-2026-12-16.md) |
| The flow's pages (approved design) | [design/pages/](design/pages/) (reference pages, `STANDARD.md` wording and frame rules), [decision 0040](decisions/0040-flow-pages-are-one-structured-document-in-one-frame.md) |
| Checking the kit by hand in a real session | [VERIFY.md](VERIFY.md) |

Plans are not kept; decisions are (0006). A plan's reasons that matter go into its decision record at retro.

## Why is this like that?

| Area | Decisions |
|---|---|
| Home repo, projects, worktrees, the repo layout (src/) | 0001, 0017, 0021, 0039 |
| Hooks: what blocks, what only records | 0002, 0018, 0019, 0004, 0028 |
| When the user is called; approvals | 0003, 0011, 0022, 0023, 0024 |
| Review independence, the team, models | 0005, 0015, 0020 |
| Skills, agents, the context budget | 0007, 0008, 0012 |
| Docs, the guide page, this map, plans vs decisions | 0006, 0014, 0032, 0044 |
| Factory, weekly check | 0009, 0010, 0034, 0035 |
| Evals | 0013, 0038 |
| Pace retro, stats, flow reports | 0016, 0025 |
| Tests and shipping (local vs GitHub, ship, test rules) | 0026, 0027, 0029 |
| Readable code, formatting | 0030 |
| Plans: tasks in waves that run at the same time; size and parts | 0031, 0037 |
| Retro log, lessons to issues, the owner's answers kept, the weekly retro review | 0033, 0035 |
| The board: columns, taking and moving tasks | 0036 |

Not here? Search the decisions: `grep -ril "<word>" docs/decisions/`. A rule with no decision behind it: say so on the questions page, do not guess.

## What we know

Measured facts and lessons, each with its source. Newest first within a topic.

| Fact | Source |
|---|---|
| On 5 small tasks, 2 runs each, the flow did not beat one plain prompt: higher on 1, lower on 2, tied on 2 (blind judge); equal hidden tests; 36× the cost, 10× the tokens, 7× the time; 69% of its cost was the opus-pinned roles | [flow-vs-prompt-2026-12-16.md](research/flow-vs-prompt-2026-12-16.md), issue 35 |
| Of 216 hook blocks, 7 (3%) stopped a real mistake; 155 were friction, 54 dead ends (about 6.9 h lost) | [hooks-effectiveness-2026-12-14.md](research/hooks-effectiveness-2026-12-14.md) |
| Tests caught at least 4 real bugs, all Windows path handling, all on GitHub CI; rules caught 0 code bugs; review agents found the security holes | 0029; pull requests 45 to 51 |
| Full local test runs took 28.5% of working time (453 of 1,588 min, 4 flows); 197 to 224 s on 8 to 12 Dec | `docs/flow-stats/`, 0026 |
| 14 of 156 test files take 84% of the suite's time | pull request 51 |
| Full suite in the cloud: 259 s → 238 s; quick suite 348 s → 115 s | pull requests 47, 51 |
| Picking tests from a map of changed files picked 149 of 156 files | 0026 |
| Test files grew from 94 (8 Dec) to about 160 (15 Dec) while every rule added tests | 0029 |
| Lessons the flow learned (one line each) | `src/workflow/skills/flow/LESSONS.md` |

## What we want to know

Open questions, each with how it will be answered. An answered one moves to "What we know" with its source.

| Question | How we will know |
|---|---|
| Does the flow beat a plain prompt on large tasks (hours of work, many files), where its plan and review should matter? | The same eval (`src/evals/compare.md`) with large past tasks |
| Why does a flow in the kit's own home stop for its owner 6 to 30 times (3 promised)? | The stops listed in the flow-vs-prompt page, one fix each, then the eval again |
| Why did no full local run finish inside 569 s on 14 Dec (3× slower than 12 Dec)? | `node src/scripts/measure-machine.js` and `node run-tests.js` on that machine |
| How often does a pull request go red on GitHub after a green local check (the price of 0026)? | Count over two weeks from GitHub checks |
| What share of failed test runs were a real failing test, not a timeout or setup? | `STATE stats` prints "Failed runs by cause" (the word each failed run stores: `timeout`, `test`, `setup`); the flow reports carry it too. Read it after two weeks |
| How many review findings were ever hit in real use? Is an edge-case test worth it? | Tag bugs that reached `main` with the finding that named them, two weeks |
| Does any rule lower agents gaming tests? | Removed test lines the reviewer flags (0029), two weeks |
| Tests' share of working time after 0026: under 10%? | `STATE stats` over the next flows |

## Adding to it

Every flow's retro is kept in [docs/retro/](retro/INDEX.md) by the engine (0033); read the newest entries when a task touches the same area. At retro, write new lines under "For the knowledge map" in `.flow/RETRO.md`: a new fact with its source, a new open question with how it will be answered, or a question now answered. After the user approves the result page, add them here (one file, no flow needed). Link to the source; never copy a doc here.

The weekly check turns the flow numbers into proposals (`node src/scripts/proposals.js`, 0034): each opens one Backlog issue; the owner moves what they want to Todo. It also reviews the retro log every week (`docs/retro/reviews/`, 0035): a lesson good enough becomes a Todo issue the agent builds itself.
