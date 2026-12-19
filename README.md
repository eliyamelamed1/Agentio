# Agentio

A kit for working with coding agents on tasks that need planning. Claude Code only; the hooks are guard rails, not a sandbox.
The flow calls you 3 times (questions, plan, result); the agent does the rest, and hooks make sure no step is skipped.

[![ci](https://github.com/eliyamelamed1/Agentio/actions/workflows/ci.yml/badge.svg)](https://github.com/eliyamelamed1/Agentio/actions/workflows/ci.yml)

CI runs the full suite on Linux and Windows, Node 18 and 22. Lost? [docs/README.md](docs/README.md) maps every doc and decision.

```mermaid
flowchart LR
  Q["1 · Questions<br/>you answer"]:::you --> P["2 · Plan page<br/>you approve"]:::you
  P --> T[Tests first] --> B[Build] --> S[Simplify] --> V[Verify] --> R[Review<br/>fresh agents] --> L[Retro]
  L --> X["3 · Explain page<br/>you check"]:::you
  classDef you fill:#fdeee2,stroke:#a8400a,color:#1a2424
```

## What is in it

| Folder | What | Status |
|---|---|---|
| [`src/workflow/`](src/workflow/) | The one engine, `/flow`: the skill, its hooks + a state script, the page builders, a version for Claude app chats | Ready |
| [`install.js`](install.js) | Installs the kit into a repo, the cloud, or a chat pack | Ready |
| [`src/guides/`](src/guides/) | The how-to guides, tagged `any task` or `code only`, project values from the config, installed as skills | Ready |
| [`src/team/`](src/team/) | 6 agents (installed in `.claude/agents/`: a builder, four reviewers, a researcher), the one model table, and the rule "who wrote it does not review it" | Ready |
| [`src/vendor/`](src/vendor/) | Other people's skills copied where their license allows (unedited, with their LICENSE and a source line); the rest are links. Opt-in install | Ready |
| [`src/guards/`](src/guards/) | One launcher per event runs the engine and the generic rules (secrets, force-push, the pre-push gate ...), caps the text per turn, and checks that an approval is the user's own | Ready |
| [`src/factory/`](src/factory/) | Opt-in cards on top of `/flow`: intake rounds, risk tiers, the three stops as gates, an optional tracker, and the weekly check | Ready |
| [`src/evals/`](src/evals/) | Did a change to the kit help? Level 1 (coverage, mechanics, cost) on every change; Level 2 (blind full runs by fresh agents) before a release; the retro gate | Ready |

Why the kit is built the way it is: the decision records in [docs/decisions/](docs/decisions/). What is in it, when each thing runs, on which model and what enforces it: one page built from the repo, [docs/guide.html](docs/guide.html) (`node src/scripts/guide.js`; `--check` runs with `node run-tests.js`).

## guards in short

- `settings.json` runs one command per event, `.claude/guards/launch.js`: the flow's rules first, then generic ones (secrets, force-push, `rm -r` on a root, a push to main or develop the user did not ask for, a push while checks are red). One answer per event.
- Musts are hooks, not advice ([0019](docs/decisions/0019-musts-are-enforced.md)): a spawn runs on the model `src/team/models.json` gives its role or task (`model ok` allows one other); with no flow open in a code repo a second or a new file is blocked (`flow off` allows the session; the loose way records it instead, and frees the files of the flow that just closed); UI work leaves verify only with a fresh desktop and phone screenshot.
- Switch a generic rule off per project: `"rules": { "<id>": false }` in `agentio.config.json`. The list: [src/guards/README.md](src/guards/README.md).
- `node src/guards/context.js` counts the text that loads on every turn against `contextBudget`; the hooks' own text per turn is capped.
- An approval counts only when it is your whole message, and each one leaves a receipt: the same turn says what was approved, and `flow-state.js status` lists every approval with its time and message, so a forged one shows up in `status` (if you look; it is not refused).

## factory in short

- Off until a project's `agentio.config.json` says `"factory": { "enabled": true }`; plain `/flow` is unchanged without it.
- A card is one file, `backlog/<id>-<slug>.md`: `node .claude/factory/cli.js new "<title>"`, then `start <id>` (a card with no risk tier is refused).
- Its stops are the flow's: the questions page shows the understanding score, the plan page is Gate A, the explain page is Gate B (acceptance proven or not, the receipts).
- The risk tier sets how many fresh reviewers sign; a tracker (Jira) is optional and never blocks; every flow ends with one decision record in `docs/decisions/`.
- `weekly-check`: once a week, with no flow open, one line offers a look at what is new for coding agents; otherwise no text. Details: [src/factory/README.md](src/factory/README.md).

## evals in short

- `node src/evals/check.js --compare` (also run by `node run-tests.js`): mechanics cases through a really installed kit, coverage of planted-defect review cases, and the cost; better, same or worse per case against `src/evals/baseline.json`. Coverage means the reviewer is told to look, not that a model caught it.
- `node src/evals/run.js plan|score-plan|report`: blind before/after runs by fresh agents; the kit writes the packets and the key, the orchestrating session spawns the agents. 3 runs per side, or it is noise.
- In the kit's own repo a retro rule that makes any case worse is rolled back before the flow leaves retro. Details: [src/evals/README.md](src/evals/README.md).

## Two ways: the loose way and the strict way

You pick the way by typing the whole message `flow trust` (the loose way, the normal one) or `flow strict` (the strict way). It is kept out of the repo, for every flow and project, until you type the other; no setting, file or agent command changes it, and each switch leaves a receipt.

- **The loose way**: after you approve the plan, the agent works to the end without calling you. When a rule that only slows the work would stop it, it does the thing, and the system (the hooks, not the agent) records it. The result page starts with "What I did past a rule (written by the system)": every record, grouped, riskiest first. A page that leaves one out is refused; a record made after the page was built makes the page old. Recorded: tests red at the end, no test command, no test file of the flow's own to run locally, a test the agent changed (old and new lines), test settings edited, changes after the review, commands the system could not read, files outside the task or the plan, code written before its test failed, questions kept for the end, plan changes from your words, edits with no flow open, a review still failing after its last round, text cut to fit a page, pace notes the agent wrote itself, the time limit raised.
  - Tests run at fixed points (the red run, verify, review, retro), not at every turn end. The time limit follows the last green run (twice its time, 240 to 900 seconds); a rise is recorded. Red after the fix tries calls nobody: the result page leads with it.
  - Review: a failure is fixed in place, with one full run and a fresh reviewer for the lens that failed; 2 review rounds, then the open findings lead the page. After a security fix the security reviewer reads the final code once more.
  - A wrong test of its own: the agent fixes it and you see the old and new lines. A fix with fewer tests or checks, or one that skips a test, is refused and kept for your final approval.
  - A change you write mid-work: the agent shows you the changed plan at once, with no checker rounds before it, for one `/flow ok` (your pick). A checker may read it meanwhile; its notes go to the work and the result page, never into the plan you approve. A page line over its length cap is cut with "…" and recorded, in both ways.
  - What only you can give (a password, an access, a push, spending, deleting data) waits for the end.
  - Between flows: the files of the flow that just closed are free for follow-up fixes. Any other change across files with no flow open is recorded and named to you in the same reply, and the next flow's result page lists it.
- **The strict way**: every rule blocks as the rest of this README says: 4 rounds of review, 6 fix rounds, the supervisor or you for a locked test or a plan change, `flow off` for a change across files with no flow open.
- **The safety list** blocks in both ways: secrets and env files; pushing to main or develop, a force push, deleting the root; a skip added with the file tools to a committed or locked test file (`.skip`, `{ skip: ... }`, `t.skip()`, `pytest.skip`, `xfail` and the like), or a bypassed git hook; the system's live copy and its records; the approval records and receipts; a hook run by hand, a nested or scheduled Claude; a reviewer reviewing its own work; any project change before you approve the plan. Your plan approval and your final approval stay yours in both ways.
- **Honest limits**: in the loose way the agent may weaken a test, widen a task or edit test settings, and you see it only on the result page; the records and the reviewers are what remains. The shell is not a sandbox (see Honest limits below).

## /flow in one minute

- **Starts by itself** when you describe a task that needs planning. `/flow <task>` forces it.
- **Questions page**: a few questions with clickable options, in plain words (kit words are refused). A question can start with a short "what happened" example. Each option lists its advantages and disadvantages; the agent marks its pick with a reason. Nothing is pre-selected; "your picks" is a valid answer. A last box, "What was unclear on this page?", goes back to the agent. Copy your answers back.
- **Plan page**: In short (problem, fix, first result), the spec open, what else the change can break, the tickets as a list, then a "stop here" line: you can approve from there. Depth is folded below. It also lists covering tests and generated files no task names (`.flow/plan-missed.json`); the plan critic must clear each one. You reply `/flow ok`.
- **Change of mind**: ask mid-flow and the agent updates the plan in the same flow (`STATE replan`, a fresh critic, one `/flow ok`; the loose way skips the critic before showing it). Finished tasks keep their record.
- **Tests first**: the agent cannot edit code until the task's test ran red. Approved tests are locked.
- **A file the plan missed**: the agent adds it with `STATE extra <file> "<why>"` and goes on; it does not call you. Never allowed as an extra file: the files that check its own work (hooks, guards, the test runner, the eval scripts, the installer, any tool config by name, or by shape (`*.config.*`, `*rc`, `.toml`, `.ini`, `.cfg`) at the project or a package root, a root dotfile but a template such as `.env.example`, build files, and the setup files a test runner loads) and the hard locks. The result page lists every extra file first.
- **The supervisor settles what would need you mid-flow** (the strict way; the loose way acts and records instead): the kit's reviewer role `codebase-owner`, spawned fresh. The hooks accept its verdict only when its agent type is exactly `codebase-owner` and every definition of that role is the one the kit installed, unchanged. A wrong locked test: it signs the exact new text and its changed lines (`.flow/UNLOCK-<task>.md`); `STATE unlock <file>` opens the test for that one fix, then it is locked again (the supervisor refuses a changed expected value; the hooks refuse a fix with fewer test or assert calls, a pattern count on the code without its comments and strings). An open decision (`STATE need` or `STATE park`): it settles it within the approved plan (`.flow/SETTLE.md`, then `STATE settle`). A plan change: it approves only what your own message mid-work asked for, quoted word for word (`.flow/REPLAN-OK.md`, then `STATE replan --supervisor`). One verdict per point, a refusal is final (a refused question is parked for you); the result page lists every verdict, every refusal and every supervisor run that left none, first, and says for each verdict whether the hooks saw the supervisor's run. A verdict counts only inside a supervisor run the hooks saw (started before its write, ended after it, its own transcript holding that Write), in the Claude Code session you approved the plan in and, on Linux, the Claude Code process. A plan change answers only a message the hooks kept and found as your own typed entry in Claude Code's transcript; while a flow is open the guard blocks the tools that schedule a prompt (CronCreate, ScheduleWakeup, triggers), and a session that scheduled one cannot back a plan change. Your `/flow unlock` and `/flow ok` still work. On by default: `"flow": { "supervisor": false }` in agentio.config.json switches all of it off, `"flow": { "agentUnlock": false }` only the unlock; an agent write cannot change either, and a switch that is false when the flow opens stays false until it closes. Honest limits: the agent starts the supervisor and writes its request. While a flow is open the guard blocks a nested Claude Code session in every spelling it can read (`claude -p`, `--agents`, `-c`, `--resume`, the npm package at any version, `node .../claude-code/cli.js`) and a script whose text names Claude Code, its Agent SDK or the hooks' records. The process check reads Linux's `/proc`: on macOS and Windows only the session is checked, so there a resumed nested session is stopped by that command-line block alone. But the agent has a shell, and Claude Code's sandbox is not switched on by the kit: a script of its own, its text disguised, can still write the hooks' records or use the Agent SDK with `resume` to sign as a supervisor in this session. Each record it would have to forge (the verdict, the run's start and stop, the run's transcript) is one more step, and the result page shows every run the hooks saw. For a hard wall, turn on Claude Code's sandbox with `~/.claude/flow-state` and the project's `.claude/` denied for writes. It is a second agent's judgement, not a proof. Strong mode only.
- **What only you can give** (a password, an access, a push or publish, spending, deleting your data), and a plan change beyond your own words: the agent parks it with `STATE park "<what>" --why "<why>"` (3 per flow at most) and finishes every task that does not need it. The result page starts with the parked points. `STATE need` calls you only when no task can move. Red tests, a locked test or an alarm cannot be parked.
- **Proof** (the strict way; the loose way checks at the fixed points above): the agent cannot end its turn while tests, typecheck or lint are red. It gets 6 fix rounds (from round 3 it writes the cause to `.flow/DIAGNOSIS.md` first; a timed-out run is no round; a stop while a helper agent still works is no round, at most 3 stops or 30 minutes per helper and 6 per session; on by default, `"flow": { "helperPause": false }` makes every red stop count). Only red after that calls you. A commit that changes a file after a green check makes the check old.
- **Review**: fresh agents (code + security; claims and numbers for research) sort findings into fix and skip-with-reason. A review or plan critique signed by the agent that wrote the work is refused ([src/team/INDEPENDENCE.md](src/team/INDEPENDENCE.md)). You see only what got fixed. A failed review gets up to 4 rounds (the loose way: 2 review rounds, fixed in place); then the flow goes on and the explain page leads with the open findings.
- **Retro**: the agent writes its own lessons and turns a repeated one into a rule; a fresh agent reads the flow's timeline and writes how the next flow can be faster (`.flow/PACE.md`). The decision record and the stats record are both written here (the next number where the repo numbers its records), and retro ends only after a green full run of the tree as it is then. Each flow leaves a stats record in `docs/flow-stats/` (`flow-state.js stats`): tamper-evident against edits that leave the out-of-repo ledger alone; an agent with shell access between flows can rewrite both.
- **Explain page**: summary with real numbers, the changes in the order the code runs, the review, a lesson card with a quiz, and one check for you to do by hand.

Task types: `feature`, `bug`, `refactor`, `research`. Every reply starts with the step list and ends with a `🔴 Need you` line only when it needs you. No hook checks the reply's format: each prompt carries one line pointing to the ADHD rules.
A tool call the flow blocks names the way out (the Edit or Write tool, a `STATE` command); in the loose way only the safety list and your two approvals still block. A block that looks wrong goes to `.flow/LATER.md`; no flow-guard block sends the agent to you. Two launcher rules still do: `force-push` and `rm-root` say to ask you.

## Install

Node 18+, Claude Code. Offline, no dependencies.

```bash
git clone https://github.com/eliyamelamed1/Agentio
cd Agentio
node install.js /path/to/your/repo          # kit into <repo>/.claude/, one launcher per event into <repo>/.claude/settings.json
node install.js --doctor                    # one line per check: installed, wired, runs here, seen in a real session
node run-tests.js                           # optional: all tests
```

New here? One-screen overview: [docs/overview.html](docs/overview.html).

First time on a machine: the 5-minute check in a real Claude Code session, [docs/VERIFY.md](docs/VERIFY.md).
The kit's tests sit in each top folder's own `test/` (root `test/`: the installer, the runner, the installed-kit layer and the shared helpers): `node run-tests.js --only <file>` (one test file), `--changed` (only what the change touches) or `--quick` (no installed-kit layer, no evals Level 1) while building; the full `node run-tests.js` before a push and in verify. The tests call the hooks and `flow-state.js` inside the test process (`test/inproc.js`); `AGENTIO_TEST_SPAWN=1 node run-tests.js` starts a node process for each call instead, as the installed-kit layer always does.

Commit `.claude/` and `agentio.config.json` with your code; teammates get the kit on pull. Fill in `agentio.config.json` (test, typecheck, lint commands, branches, language). Restart Claude Code and describe a task.

| Where you work | Command |
|---|---|
| A repo | `node install.js <repo>` |
| A home repo (projects inside it) | `node install.js --home [dir]` (see [Home repo](#home-repo)) |
| Claude cloud sessions (they ignore a repo's hooks) | `node install.js --cloud <repo>`, then put `sh .claude/agentio-cloud-setup.sh` in the environment's setup script |
| Claude app chats (no hooks there) | `node install.js --chat <out-dir>`: gives `flow-chat.skill` and `PROJECT-RULES.template.md` |
| Take the hooks out | `node install.js --remove <repo>` |
| A git pre-push hook that runs your checks | `node install.js --git-hook <repo>` |

Re-running updates the kit in place and keeps your config and `LESSONS.md`; an older install's hook commands are replaced by the launcher. An older install in `~/.claude` is switched off (only its hooks are removed from `~/.claude/settings.json`) so nothing fires twice. Details, commands and limits: [`src/workflow/INSTALL.md`](src/workflow/INSTALL.md).

## Home repo

Agentio itself can be the place you open Claude Code in. Your projects live inside it, each in its own folder.

```
Agentio/            <- Claude Code opens here
  .claude/          <- the kit, committed, works right after clone
  projects/         <- gitignored (projects/* in .gitignore)
    my-app/
    dashboard/
```

```bash
git clone https://github.com/eliyamelamed1/Agentio && cd Agentio
claude                                        # open Claude Code here
git clone <project-url> projects/<name>       # once per project
```

`projects/` is not synced by Agentio: push each project to its own remote. Each project gets its own flow, its own `.flow/` and its own `agentio.config.json`. The agent picks the project from the folder it works in, or by `flow-state.js use <name>`. `home` is reserved for the home itself, so a folder `projects/home` is not a project. When more than one thing waits for you (a plan to approve, a question), a bare `ok` approves nothing: reply `ok <name>`.

To set up another folder as a home: `node install.js --home <dir>` (it also adds `projects/*` and `!projects/.gitkeep` to that folder's `.gitignore`). After changing `src/workflow/`, run `node install.js --home` again, when no flow is open; after the home's own flow, the agent runs it once the flow closes. `node install.js --home --check` fails when `.claude/` no longer matches `src/workflow/` (files the open flow's plan names are listed as waiting, not failed), when a hook is missing or weaker in the settings (narrower matcher, shorter timeout, `disableAllHooks`), or when `"home": true` is gone.

Each project's own skills, agents and settings hooks do not load from a session opened at the home, so `--home` installs them as a *project pack*: prefixed copies (`<name>-<skill>`) in the home's `.claude/` and the hooks in `.claude/settings.local.json`, never committed. Run it again after a project changes them; `--home --check` reports the drift per project. Details: [src/workflow/INSTALL.md](src/workflow/INSTALL.md#project-packs), decision 0017.

### What is protected while a flow is open

| How | What |
|---|---|
| **Blocked before it happens** (the guard reads the tool call) | Edits by the file tools to locked tests, files outside the task, the frozen plan and the kit; shell commands whose target it can read (`>`, `rm`, `mv`, `cp`, `tee`, `sed -i` ...); commands it cannot read; running the installer; running a hook or the launcher by hand, or a script file whose text mentions them (always, flow open or not; a short list of the kit's own read-and-generate scripts is trusted by exact path; see the limits in `src/workflow/INSTALL.md`); a write the guard can read to Claude's own transcripts, the hooks' own records (`~/.claude/flow-state/`: state, timeline, stats ledger, review-depth baseline) or the flow stats records (`docs/flow-stats/`), flow open or not; a command it cannot read only while a flow is open (between flows a disguised `node -e` can still rewrite them); an agent write that switches a rule off. |
| **Caught after it happens** (a seal: a fingerprint kept outside the repo) | The locked tests (sealed at red), every project file before the plan is approved (questions, plan, reproduce), and the approved plan; from build on, in a git project, a file outside the task (`CHANGED OUTSIDE THE TASK`, accepted only by your `scope ok`). Whatever command changed one, every prompt then shows `SEAL BROKEN in <project>: <files>`, and nothing moves on, is approved or proven until the file is restored (it heals by itself) or you type `seal ok` (`seal ok <project>` in a home; a bare `seal ok` with several broken projects clears none). A seal record that is missing or damaged counts as broken. |

So in the build phase everyday git (`pull`, `checkout main`, `revert`, `stash`, `reset --hard`) is allowed in a project: if it changes a locked test, the seal says so.

The table is the strict way. In the loose way, after the plan approval, a locked test of the agent's own, a file outside the task, a command the guard cannot read and a file changed outside the task go through and are recorded (the result page lists them); the safety list above still blocks.

- The live hooks and page builder: `.claude/hooks/flow-*.js`, `agentio-user-hooks.js`, `agentio-packs.js`, `agentio-packs-run.js`, `agentio-packs-lib.js`, `independence.js`, `.claude/guards/**/*.js`, `.claude/factory/**`, `.claude/team/lib.js` and `models.json`, `.claude/skills/flow/build-page.js`, `modules-svg.js`, `overview-template.html` and every file of `parts/` (the pages' code, look and font).
- Claude settings: `.claude/settings.json`, `.claude/settings.local.json`, `~/.claude/settings.json`.
- Flow state: `~/.claude/flow-state/`; in each project `.flow/state.json`, `VERIFY.md`, `config.json`, the pages, and `plan.json`/`tasks.json` once approved.
- `agentio.config.json` and `.claude/agentio-cloud-setup.sh`.
- In a home: the sources `src/workflow/`, `src/vendor/`, `install.js`, `src/scripts/install/`, `run-tests.js`, `src/guards/*.js` (the README stays editable), `src/factory/*.js` and `src/factory/templates/`, `src/evals/*.js` and `src/evals/baseline.json` (the cases stay editable), `src/team/lib.js`, `src/team/models.json` (the home's own flow may edit the kit sources its plan names: the current task's in tests and build, any task's in verify and simplify); running the installer (only `--home --check`, `--doctor`, `--print`, `--help` and `--chat <dir>` pass); and git in the home that moves tracked files (pull, merge, checkout of a branch, reset, restore, stash, clean).
- Not protected: the skill's `.md` text (the retro edits it), the role files (`src/team/roles/`, `.claude/agents/`), and a project's cards (`backlog/`, the factory's working records: the tier and acceptance that count are kept out of the repo). Build output, `node_modules`, `.env` and what `.gitignore` ignores are free.

A fingerprint of the hooks and settings is taken when a flow opens. If it changes during the flow, every prompt shows `KIT CHANGED DURING A FLOW` and nothing can be approved or proven until you type `kit ok`.

### Working on the kit itself

Clone Agentio into `projects/agentio` and work there, like any project.
The home's own copy (`src/workflow/`, `.claude/`, `install.js`) is locked while any flow is open, except the kit sources the home's own flow plan names.
When done, pull the change into the home and run `node install.js --home` with no flow open.

## Honest limits

- Hooks stop the normal shortcuts. They are not a security wall: a determined agent can still get around them.
- The loose way trusts the agent more: it may weaken a test (with as many checks), widen a task or edit test settings, and you see it only at the end, on the result page. The shell is not a sandbox. Type `flow strict` to go back to every rule blocking.
- Tested by calling the hooks the way Claude Code calls them. Run the 2-minute check in `INSTALL.md` on your setup.

## Third-party skills

Other people's skills live in [`src/vendor/`](src/vendor/), one folder per author with their `LICENSE` and a `SOURCE.md` (where, which commit, when, what changed, a hash of every file). A skill is copied only where its license clearly allows it, and taken from upstream unedited; the rest are links in [`src/vendor/LINKS.md`](src/vendor/LINKS.md). The skills the flow calls install with it; every other one installs only when `agentio.config.json` lists it, e.g. `"vendor": ["task-observer", "grill-me"]`, because each installed skill adds an always-loaded description. A plain copy of the repo carries every copied skill; none ships a script that downloads anything (the two cloud-database skills still tell the agent to use the network for their subject: see Offline in src/vendor/README.md). More: [src/vendor/README.md](src/vendor/README.md), [decision 0012](docs/decisions/0012-third-party-skills-copied-only-where-the-license-allows.md).

<!-- vendor:start -->
| skill | license | where | installs |
|---|---|---|---|
| i-have-adhd | MIT | src/vendor/ayghri/i-have-adhd | with the flow |
| animation-vocabulary | MIT | src/vendor/emilkowalski/animation-vocabulary | opt-in |
| apple-design | MIT | src/vendor/emilkowalski/apple-design | opt-in |
| emil-design-eng | MIT | src/vendor/emilkowalski/emil-design-eng | opt-in |
| find-animation-opportunities | MIT | src/vendor/emilkowalski/find-animation-opportunities | opt-in |
| improve-animations | MIT | src/vendor/emilkowalski/improve-animations | opt-in |
| pick-ui-library | MIT | src/vendor/emilkowalski/pick-ui-library | opt-in |
| prototype | MIT | src/vendor/emilkowalski/prototype | opt-in |
| review-animations | MIT | src/vendor/emilkowalski/review-animations | opt-in |
| code-review | MIT | src/vendor/mattpocock/code-review | with the flow |
| codebase-design | MIT | src/vendor/mattpocock/codebase-design | opt-in |
| diagnosing-bugs | MIT | src/vendor/mattpocock/diagnosing-bugs | with the flow |
| domain-modeling | MIT | src/vendor/mattpocock/domain-modeling | with the flow |
| grill-me | MIT | src/vendor/mattpocock/grill-me | opt-in |
| grill-with-docs | MIT | src/vendor/mattpocock/grill-with-docs | opt-in |
| grilling | MIT | src/vendor/mattpocock/grilling | with the flow |
| improve-codebase-architecture | MIT | src/vendor/mattpocock/improve-codebase-architecture | opt-in |
| retro | MIT | src/vendor/mattpocock/retro | with the flow |
| tdd | MIT | src/vendor/mattpocock/tdd | with the flow |
| to-spec | MIT | src/vendor/mattpocock/to-spec | with the flow |
| to-tickets | MIT | src/vendor/mattpocock/to-tickets | with the flow |
| wayfinder | MIT | src/vendor/mattpocock/wayfinder | opt-in |
| writing-for-agents | MIT | src/vendor/mattpocock/writing-for-agents | with the flow |
| neon | Apache-2.0 | src/vendor/neondatabase/neon | opt-in |
| neon-postgres | Apache-2.0 | src/vendor/neondatabase/neon-postgres | opt-in |
| task-observer | CC-BY-4.0 | src/vendor/rebelytics/task-observer | opt-in |
| impeccable | Apache-2.0 | https://github.com/pbakaus/impeccable/tree/fd00b34ef636a3b69b82e500b18370664dc9274e/.claude/skills/impeccable | link only |
| neon-ai-gateway | Apache-2.0 | https://github.com/neondatabase/agent-skills/tree/main/skills/neon-ai-gateway | link only |
| neon-auth | Apache-2.0 | https://github.com/neondatabase/agent-skills/tree/main/skills/neon-auth | link only |
| neon-functions | Apache-2.0 | https://github.com/neondatabase/agent-skills/tree/main/skills/neon-functions | link only |
| neon-object-storage | Apache-2.0 | https://github.com/neondatabase/agent-skills/tree/main/skills/neon-object-storage | link only |
| neon-realtime | Apache-2.0 | https://github.com/neondatabase/agent-skills/tree/main/skills/neon-realtime | link only |
<!-- vendor:end -->

## Credits

Method skills (grilling, spec, tickets, TDD, code review, retro) from [mattpocock/skills](https://github.com/mattpocock/skills), MIT.
Reply style from [ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd), MIT.
The other copied skills and their authors: the table above and the third-party section of [LICENSE](LICENSE).

MIT © 2026 Eliya Melamed
