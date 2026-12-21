# Agentio

The words of the kit: hooks, guards, guides and a flow that make an AI agent's work on a repo safe and checkable. Only words that confuse or clash are here, one meaning each.

Rules: a term is added only through a plan task of a flow. When two words compete, the agent proposes the winner and the owner approves it.

## Language

### Flow

**Flow**:
One task run by `/flow`: interview and plan until the owner types `go`, then alone to the end, through four **phases**. Run with `node src/core/cli.js`.
_Avoid_: run, session, pipeline

**Phase**:
One step of a **flow**: interview, plan, build, ship. Leaving plan needs the owner's `go`.
_Avoid_: stage, step

**Task tier**:
How deep one task goes: 0 small (1-2 files, no risk, clear), 1 a few steps, 2 large, risky or unclear. Fixed rules give it (`cli.js tier`); it is measured again when build ends and only goes up. Not the **risk tier** of a card.
_Avoid_: depth, size, level

**Risk tier**:
The factory card's own tier (`card.tier`: what the change can damage, and so which how much review it needs). Separate from the **task tier**; a high or medium risk tier gives task tier 2.
_Avoid_: tier alone, when the **task tier** is meant

**Interview**:
The agent asking the owner what the repo and the docs cannot answer, before the plan. On the **board** it is the first half of **Task enrichment**.
_Avoid_: grilling, Q&A

**Safety list**:
The five rules the hook blocks: secrets and env files, a push to main or develop, a force push, deleting the root or home, skipped tests or a bypassed git hook.

**Decision**:
A choice that is settled and not asked again, kept as one file in `docs/decisions/` with its why and what was rejected (0006). A flow writes at most one.
_Avoid_: ADR, rule

**Knowledge map**:
`docs/README.md`: the vision, the **decisions**, what is known and what is open, read at every start and written back at **retro** (0032).
_Avoid_: docs index, map

**Wave**:
A group of board tasks (a GitHub milestone) done together: 1 the kit gets tiers, 2 measure and learn, 3 knowledge and docs, 4 board and release.
_Avoid_: batch, sprint

**Board**:
The GitHub issues of the repo seen as columns; the column of a **card** is its label (0036).
_Avoid_: tracker, kanban

**Card**:
One issue on the **board**. In the **factory**, a card is the task file the factory works from (0009).
_Avoid_: ticket, story

**Task enrichment**:
The column where a task gets its **interview** and then its **enriched plan**.
_Avoid_: refinement, grooming

**Enriched plan**:
The issue comment headed `Enriched plan` that any agent can build from alone: why, what, files, acceptance, estimate.
_Avoid_: spec, ticket description

**Approved (task)**:
The column of tasks whose **enriched plan** the owner accepted; only the owner puts a card there.
_Avoid_: ready, approved

**Stacked pull requests**:
The parts of one task over 60 minutes or 400 lines, each pull request based on the one before (0037).
_Avoid_: chained PRs, part PRs

**Release**:
The merge of `develop` into `main`; it moves cards from Staging to Production.
_Avoid_: deploy, ship

### Kit parts

**Kit**:
Everything this repo installs into a project: **hooks**, **guards**, **guides**, **roles** and the **flow**.
_Avoid_: framework, toolkit

**Home repo**:
A checkout of the kit that holds other projects under `projects/`, each with its own **flow** (0001).
_Avoid_: workspace, monorepo

**Guide**:
A how-to folder under `src/guides/` (testing, git, styling) that an agent reads when the task matches. It is advice; it blocks nothing.
_Avoid_: skill (for these folders), doc


**Vendor skill**:
A third-party skill copied under `src/vendor/` where its licence allows (0012).
_Avoid_: plugin, dependency

**Role**:
One of the six agents of the team (0015), each a file with fixed instructions.
_Avoid_: persona, sub-agent

**Hook**:
The one script Claude Code runs on a prompt and before a tool call (`src/core/hook.js`). It enforces the **safety list** and the approval.
_Avoid_: trigger, plugin

**Factory**:
The opt-in part that builds **cards** one after another without the owner (0009).
_Avoid_: pipeline, autopilot

**Weekly check**:
The kit's own scheduled review of itself and of what it depends on; it opens proposals as Backlog issues (0010, 0034).
_Avoid_: cron, audit

**Eval**:
A measurement of the **kit**, not of a project. Level 1 is deterministic and runs on every change; Level 2 is blind full runs by fresh agents before a **release** (0013).
_Avoid_: test, benchmark
