# Agentio

A small kit for working with coding agents on tasks that need planning. Claude Code only; the hook is a guard rail, not a sandbox.
You answer a few questions and approve one plan by typing `go`; then the agent works alone to the end.

[![ci](https://github.com/eliyamelamed1/Agentio/actions/workflows/ci.yml/badge.svg)](https://github.com/eliyamelamed1/Agentio/actions/workflows/ci.yml)

CI runs the full suite on Linux and Windows, Node 18 and 22. Lost? [docs/README.md](docs/README.md) maps every doc and decision. The old, larger kit is kept under the git tag `old-kit-2026-12-21`; what stays and what went: [docs/rebuild-2026-12-21/MAP.md](docs/rebuild-2026-12-21/MAP.md).

```mermaid
flowchart LR
  I["Interview"] --> P["Plan"] --> G["you type: go"]:::you --> B[Build] --> S[Ship]
  classDef you fill:#fdeee2,stroke:#a8400a,color:#1a2424
```

## What is in it

| Folder | What | Status |
|---|---|---|
| [`src/core/`](src/core/) | The new core: the task state, the one hook, the five safety rules, the CLI (`start`, `tier`, `next`, `status`, `done`), the task tier | Ready |
| [`src/workflow/`](src/workflow/) | The `/flow` skill: interview and plan until `go`, then alone to the end | Ready |
| [`install.js`](install.js) | Installs the kit into a repo or a home repo | Ready |
| [`src/guides/`](src/guides/) | The how-to guides, tagged `any task` or `code only`, project values from the config, installed as skills | Ready |
| [`src/team/`](src/team/) | 6 agents (installed in `.claude/agents/`), the one model table | Ready |
| [`src/vendor/`](src/vendor/) | Other people's skills copied where their license allows (unedited, with their LICENSE and a source line); the rest are links. Opt-in install | Ready |
| [`src/factory/`](src/factory/) | Opt-in cards: intake checks, risk tiers, an optional tracker, and the weekly check | Ready |
| [`src/evals/`](src/evals/) | Did a change to the kit help? Cases, cost, blind runs against plain Claude | Ready |
| [`src/records/`](src/records/) | The decision-record reader and the owner-only file list used by the decisions script and auto-merge | Ready |

Where it is going: [docs/VISION.md](docs/VISION.md). Why it is built the way it is: the decision records in [docs/decisions/](docs/decisions/). Research already done: [docs/research/INDEX.md](docs/research/INDEX.md).

## The core in short

- One approval. The owner's whole message `go` (also `ok`, `approve`) approves the plan. Before it only `docs/` can change. After it: no stops, no scope rules, no mode pick.
- Five safety rules, and nothing else blocks: secrets and env files; a push to main or develop; a force push; deleting the root or home; skipped tests or a bypassed git hook. The shell is not a sandbox: these are best effort on the command text.
- State is one file, `.agentio/state.json`, never committed. Events go to `.agentio/log.jsonl`.
- Task tier 0, 1 or 2 from fixed rules: `node src/core/cli.js tier <files> <risk> <clear> [steps]`. It is measured again when build ends (changed files, risky paths) and only goes up. Tier 0 skips the interview and plan.
- Numbers: `node src/core/cli.js report` writes counts and medians (no text) to `.agentio/report.json`; `node src/scripts/improve.js` turns them into propose-only suggestions, each with a prediction and how to check it. Nothing is sent anywhere until `telemetry.repo` names the owner's private repo; then `node src/core/cli.js send` ships the archive, and `node src/scripts/improve.js --archive <clone>/reports` proposes over all projects.
- Review: before `done` the skill spawns a fresh `codebase-owner` (tier 1 and 2); research tasks use `researcher` + `research-auditor`; visible changes `user-advocate`.

## factory in short

- Off until a project's `agentio.config.json` says `"factory": { "enabled": true }`.
- A card is one file, `backlog/<id>-<slug>.md`: `node .claude/factory/cli.js new "<title>"`, then `start <id>` (a card with no risk tier is refused); it opens the task in the core.
- The risk tier sets how much review a card gets; a tracker (Jira) is optional and never blocks.
- `weekly-check`: ask for it about once a week; it reports what is new for coding agents. Details: [src/factory/README.md](src/factory/README.md).

## evals in short

- `node src/evals/check.js --compare` (also run by `node run-tests.js`): cases and cost; better, same or worse than the baseline.
- `node src/evals/run.js plan|score-plan|report`: blind before/after runs by fresh agents. Details: [src/evals/README.md](src/evals/README.md).

## Install

Node 18+, Claude Code. Offline, no dependencies.

```bash
git clone https://github.com/eliyamelamed1/Agentio
cd Agentio
node install.js /path/to/your/repo          # kit into <repo>/.claude/, the hook into <repo>/.claude/settings.json
node install.js --doctor                    # one line per check: installed, wired, runs here
node run-tests.js                           # optional: all tests
```

New here? One-screen overview: [docs/overview.html](docs/overview.html). First time on a machine: the 5-minute check, [docs/VERIFY.md](docs/VERIFY.md).
The kit's tests sit in each top folder's own `test/` (root `test/`: the installer, the runner and shared helpers): `node run-tests.js --only <file>` runs one.

Commit `.claude/` and `agentio.config.json` with your code. Fill in `agentio.config.json` (test, typecheck, lint commands, branches, language). Restart Claude Code.

| Where you work | Command |
|---|---|
| A repo | `node install.js <repo>` |
| A home repo (projects inside it) | `node install.js --home [dir]` (see [Home repo](#home-repo)) |
| Check the copy | `node install.js --check <repo>` or `--home --check` |
| Take the hook out | `node install.js --remove <repo>` |

Re-running updates the kit in place and keeps your config; an older install's launcher and old engine files are replaced by the core hook.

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

`projects/` is not synced by Agentio: push each project to its own remote. To set up another folder as a home: `node install.js --home <dir>` (it also adds `projects/*` and `!projects/.gitkeep` to that folder's `.gitignore`). After changing `src/core/` or `src/workflow/`, run `node install.js --home` to refresh the committed `.claude/` copy; `node install.js --home --check` (and CI) fails when it differs.

## Honest limits

- The hook stops the normal shortcuts. It is not a security wall: a determined agent can still get around it.
- After `go` the agent may weaken a test, widen a task or edit test settings, and you see it only at the end. That is the owner's choice (docs/rebuild-2026-12-21/MAP.md).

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
| update-design-log | MIT | src/vendor/orrozen/update-design-log | opt-in |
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
