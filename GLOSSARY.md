# Agentio

The words of the kit: hooks, guards, guides and a flow that make an AI agent's work on a repo safe and checkable. Only words that confuse or clash are here, one meaning each.

Rules: a term is added only through a plan task of a flow. When two words compete, the agent proposes the winner and the owner approves it.

## Language

### Flow

**Flow**:
One task run by `/flow` from the first question to the owner's final approval, through fixed **phases**. A task has one flow; a flow has one type (feature, bug, refactor, research).
_Avoid_: run, session, pipeline

**Phase**:
One step of a **flow** (questions, plan, tests, build, simplify, verify, review, retro, explain). The engine moves to the next one only when the phase left what it must.
_Avoid_: stage, step

**Task tier**:
How deep one task goes: 0 small (1-2 files, no risk, clear), 1 a few steps, 2 large, risky or unclear. Fixed rules give it with a reason (`STATE tier`); a **flow** saves it at its start. Not the **risk tier** of a card.
_Avoid_: depth, size, level

**Risk tier**:
The factory card's own tier (`card.tier`: what the change can damage, and so which review lenses it needs). Separate from the **task tier**; a high or medium risk tier gives task tier 2.
_Avoid_: tier alone, when the **task tier** is meant

**Stage page**:
Any page a **flow** builds for the owner: the **questions page**, the **plan page** or the **result page**. All are built by code from one set of parts (0042).
_Avoid_: flow page, artifact

**Questions page**:
The **stage page** of the questions **phase**: the **read-back** and the open decisions, each with options and the agent's pick.
_Avoid_: interview page, grill page

**Interview**:
The owner answering the **questions page**, in one or more rounds. On the **board** it is the first half of **Task enrichment**.
_Avoid_: grilling, Q&A

**Read-back**:
The agent's own statement of the behaviour asked for, as "When X → Y" lines, which the owner confirms on the **questions page**.
_Avoid_: summary, spec

**Plan page**:
The **stage page** that shows the plan of a **flow**: its tasks, their files and tests, and the **waves**. Only the owner approves it, or the agent itself in **Auto mode**.

**Result page**:
The last **stage page** of a **flow**: what changed, the proof, and what was done past a rule. The phase that builds it is still named `explain`.
_Avoid_: explain page, summary page

**Plan mode**, **Auto mode**:
The owner's pick per task (0041). In Plan mode the owner approves the **plan page**; in Auto mode the agent approves its own plan after a fresh critic and ships to `develop`.
_Avoid_: manual mode, autopilot

**The loose way**, **the strict way**:
How hard the rules hold after the plan approval. In the loose way (the normal one, 0024) a rule that only slows the work records and does not block; in the strict way every rule blocks. Not the same thing as **Plan mode** / **Auto mode**.
_Avoid_: trust mode, strict mode

**Safety list**:
The rules that block in both ways: secrets, a push to main or develop, a force push, skipped tests, the approval records.

**Retro**:
The **phase** after review that writes up to three **lessons** and the flow's **decision**.
_Avoid_: retrospective, post-mortem

**Decision**:
A choice that is settled and not asked again, kept as one file in `docs/decisions/` with its why and what was rejected (0006). A flow writes at most one.
_Avoid_: ADR, rule

**Lesson**:
One line from a **retro** that a future agent can follow. A lesson is advice until a **hook** or **guard** enforces it; then it is a **gate**.
_Avoid_: rule, learning

**Knowledge map**:
`docs/README.md`: the vision, the **decisions**, what is known and what is open, read at every start and written back at **retro** (0032).
_Avoid_: docs index, map

**Supervisor**:
The `codebase-owner` agent when it settles, in the strict way, what would otherwise call the owner mid-flow (0023).
_Avoid_: approver, manager

**Park**:
To keep a point only the owner can settle for the final approval and go on with the rest (`STATE park`).
_Avoid_: defer, block

**Replan**:
A change to the approved plan that the owner asked for mid-flow, made in place and shown for one approval (0022).
_Avoid_: new flow, re-interview

**Wave**:
A group of plan tasks that can run at the same time; the **plan page** shows the plan as waves (0031).
_Avoid_: batch, parallel group

**Extra file**:
A file the plan missed that a task needed; it is recorded and leads the **result page**.

### Board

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
The issue comment headed `Enriched plan` that any agent can build from alone: why, what, files, acceptance, estimate. It is not the **plan page** of a flow.
_Avoid_: spec, ticket description

**Approved (task)**:
The column of tasks whose **enriched plan** the owner accepted; only the owner puts a card there.
_Avoid_: ready, approved

**Approved (Result)**:
The column of built and merged tasks that wait for the owner to check the result.
_Avoid_: done, review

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

**Project pack**:
A project's own skills, agents and hooks, installed into the **home repo** as prefixed, uncommitted copies (0017).
_Avoid_: plugin, bundle

**Guide**:
A how-to folder under `src/guides/` (testing, git, styling) that an agent reads when the task matches. It is advice; it blocks nothing.
_Avoid_: skill (for these folders), doc

**Guide page**:
`docs/guide.html`, the page built from the repo that shows every part of the **kit** (0014). Never called "the guide".

**Vendor skill**:
A third-party skill copied under `src/vendor/` where its licence allows (0012).
_Avoid_: plugin, dependency

**Role**:
One of the six agents of the team (0015), each a file with fixed instructions.
_Avoid_: persona, sub-agent

**Hook**:
A script Claude Code runs on an event (before a tool, at a stop). A hook is where a rule is enforced (0019).
_Avoid_: trigger, plugin

**Guard**:
A **hook** that checks an action before it happens and can refuse it (0002). The shell guard is a tripwire, not a sandbox (0018).
_Avoid_: validator, filter

**Seal**:
A fingerprint of a file kept outside the repo that catches a change after it happens: the **locked tests**, the approved plan (0002).
_Avoid_: checksum, lock

**Locked test**:
A test recorded as failing at `STATE red`; from then on it is under **seal** and only an unlock opens it.
_Avoid_: frozen test, sealed test

**Receipt**:
The record the system writes when the owner approves: what was approved, in the same turn (0003). An approval is the owner's act; the receipt is its proof.
_Avoid_: approval record, sign-off

**Gate**:
A check that must pass before work moves on: a **phase** gate in the flow, GitHub's required checks at shipping (0027), or a **lesson** turned into an enforced rule.
_Avoid_: check, guard

**Factory**:
The opt-in part that builds **cards** one after another without the owner (0009).
_Avoid_: pipeline, autopilot

**Weekly check**:
The kit's own scheduled review of itself and of what it depends on; it opens proposals as Backlog issues (0010, 0034).
_Avoid_: cron, audit

**Eval**:
A measurement of the **kit**, not of a project. Level 1 is deterministic and runs on every change; Level 2 is blind full runs by fresh agents before a **release** (0013).
_Avoid_: test, benchmark
