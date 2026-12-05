# Decisions
- Shape: one workflow in layers. /flow is the base; cards, roles, risk tiers and rule hooks are add-ons per repo. (user, 4 Dec)
- Scope: everything from the zbite kit in one go. (user) Still split into small tasks, each checked alone. (agent: otherwise nothing can be verified)
- zbite installs the kit from Agentio and keeps only its own files. Reverses the 20 Oct "stays in this repo" decision. (user)
- Others' skills: copy where the license allows, links for the rest. (user)
- Install into each repo's .claude/, not ~/.claude. /flow moves there too. (user)
- Jira is optional: cards are already files in the repo. (agent, from the kit)
- Five parts by the question each answers: factory, flow, team, guides, guards. Names are the user's pick on the plan page. (agent proposal)
- "Who wrote it does not review it" is written once, in team, and enforced by guards. (user asked; agent proposal)
- Sixth part: evals. Cheap fixed cases on every change; full blind before/after runs by a fresh agent before a release. (user asked, 4 Dec)
- The kit serves any task, not only code: every item is tagged "any task" or "code only". (user asked)
- Order changed after the plan critic: guards before factory; flow folded into T1. (agent)
- Names: factory · workflow · team · guides · guards · evals. (user, 4 Dec) The folder is workflow/; the command stays /flow unless the user says otherwise.
- Work style: stacked PRs, one per task; each task gets a model by difficulty from the team model table. (user)
- Round 2 open: which questions / plan / decision page; map vs Wayfinder; who merges.
- Round 2 answers: questions page = zbite's round page; decision page kept; PRs merge when tests pass and a review agent approves; add model per task, understanding score, first eval = question pages. Plan page: user wants full examples of A and B before deciding. (user, 4 Dec)
- Three targets: code repo, non-code task, artifact in a chat (Life Dashboard). (user)
- Context budget: a check that the kit does not load too many rules and skills per turn. (user)
- Repo: reuse eliyamelamed1/piano-falling-tiles as Agentio; its old content may go. (user)
- Plan page design (user, 4 Dec, picked in the lab): zbite's minimal document look as the base. Summary = icon + label, short text. A "stop here" line. Tasks = rows that open, each row shows name + result + needs + model. Inside a task = labeled list. A little color. A note box per task. Picture = before/after + build order.
- Lesson: a selector like [data-level] also matched <body>, so every tap re-rendered the page. Select by tag (button[data-x]); test real taps on folds and typing in notes, not only script clicks.
- Plan page, final picks (user, 4 Dec): task rows show the name only; an open task shows 3 lines (does, done when, risk) with the rest folded; the spec is the first row; each task is one stacked PR.
- workflow gets its own task (T2); 10 tasks: 9 stacked PRs in Agentio + 1 in zbite. (user caught that it had no task, 4 Dec)
- Plan page: each ticket shows an indicative title and the model that builds it; details only in the spec row. (user)

## Added while building T1 (2026-12-04)

- **Home repo.** Agentio is the folder you open Claude Code in. Projects live in `projects/<name>/` (gitignored), each with its own flow. Installing into a single repo stays as an option. This replaces "install into each repo" as the default.
- **Two layers of protection.** A small guard blocks the obvious things before they happen; a seal (fingerprints of locked tests, of the project before plan approval, of the approved plan and of the kit) catches any other change after it happens. Chosen after three reviews kept finding new shell commands the guard could not predict.
- **Working on the kit itself** happens in a second clone at `projects/agentio`; the live copy in the home is locked while any flow is open.
- **Left for T5 (guards):** a script file that calls a hook to fake the user's "ok"; nested repos inside a project; uneven handling of `bash run.sh` vs `./run.sh`.

## Added while building T2 (2026-12-04)

- **One engine in `workflow/`.** `flow/` is gone; targets keep `.claude/hooks/flow-*.js`, `.claude/skills/flow/` and the `/flow` command.
- **A plan says what else it can break** (`spec.canBreak`, "what could break → how we will notice", or "nothing: <reason>"). Required for feature, bug and refactor; optional for research. (agent, from feature-flow)
- **Research gets a plan stop** (questions → plan → work → review → retro → explain): the plan is reviewed by a fresh agent like any plan, and project files are locked until it is approved. Still no red test and no build. (agent: item 5 of the T2 ticket)
- **The plan page is static HTML** (`plan-page.js` + `plan-template.html`), so it reads without a script and its markup can be tested. Both files are guard-protected and in the kit fingerprint. Ticket limit raised from 9 to 12 because tickets are now plain rows.

## Added while building T5 (2026-12-05)

- **One launcher per event** (`.claude/guards/launch.js <Event>`) for UserPromptSubmit, PreToolUse, Stop and SessionStart. SessionStart is new: the prompt check needs to know a session's start. PreToolUse waits 900 s, like Stop, because the pre-push gate runs the checks inside it. flow-turn, flow-guard and flow-proof export a function and keep a thin command line for their tests.
  - *Superseded (T5 usability review):* three events now (no SessionStart: the busy/free record it fed is gone). PreToolUse waits 300 s with `"onFailure": "block"`; the pre-push gate accepts a recent green record of the same tree at once and otherwise stops at its own deadline (270 s), naming the command to run by hand.
- **Approvals need Claude Code's own prompt** (`guards/prompt.js`): the docs give no hook-only signal and the transcript may lag, so the session's own busy/free record (kept by the launcher) and the transcript (path, session, no open tool call, not rewritten) are combined. A background process that fakes a prompt after the turn ended stays possible; written in the limits.
  - *Superseded (T5 usability review):* a real approval must never be lost, delayed or refused. The busy/free refusal is removed. Approvals count by form (the whole message) and each accepted one leaves a receipt (`guards/receipts.js`): one line in the same turn and a record `flow-state.js status` lists. The hooks docs give no field telling a typed prompt from a turn Claude Code starts itself.
- **Scope check from build on** is git-only: without git, untracked scratch files (a toy test's switch) cannot be told from a change. A missing scope record is taken again rather than counted as broken.
- **Rules from the private hooks:** moved when generic and useful in any project; the ones tied to that project's tools (its message tool, its tracker, its database host, its pages) stay there. `cut-short` (a push piped into tail) was dropped: the engine runs the checks itself. The model table at session start is the team's (T4), not repeated.
