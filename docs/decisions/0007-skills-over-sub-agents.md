# 0007 Skills over sub-agents: six agents, the rest are guides

- **Decision:** A role is a sub-agent only when it needs its own context, fewer tools, another model, or an independent review. Six remain: `builder`, `codebase-owner`, `definition-checker`, `research-auditor`, `researcher`, `user-advocate`. Every other role is knowledge, kept as a guide (a skill); running the agents is the flow skill's job. The builder has no model of its own: each spawn passes its task's model from the model table.
- **Why:** Every agent's name and description loads in every session, and a role that is only know-how gains nothing from a separate context. The four reviewers must be fresh agents for "who wrote it does not review it"; the builder and researcher keep long work out of the main context.
- **Rejected:** 22 role agents (3,645 characters of descriptions on every turn, most never spawned); no agents at all (no independent review, no isolation).
- **Date:** 2026-12-05

## Where each old role went

| old role | now |
|---|---|
| backend-engineer | agent `builder` (module entry points, thin routes, glossary terms) |
| frontend-engineer | agent `builder` (client rules and its lessons) |
| tester | guide `testing` (what the task missed, the lessons); the builder writes tests, `codebase-owner` reviews them |
| quality-lead | guide `testing` (after the merge and before a release, merge freeze, flaky tests, findings as lessons) |
| staging-patrol | dropped as an agent: a scripted check the main session runs; guide `testing` says how |
| qa-explorer | agent `user-advocate` (the walk: phone first, by clicking, findings file) |
| ui-ux-designer | guide `design-workflow` (Designing, and its lessons as frames) |
| ux-researcher | guide `ux-audit` (persona walkthroughs, findings with permanent ids) |
| cto | new guide `architecture` (the how before the build, platform health); its security and code review lens: agent `codebase-owner` |
| ceo | new guide `task-definition` (value); its plan lens: a checklist line of `definition-checker`; weekly proposals and the business compass dropped (project-specific) |
| product | new guide `task-definition` (problem, Given / When / Then, test cases, out of scope); a checklist line of `definition-checker` |
| token-keeper | guide `claude-md`, section "Token cost of a plan or a change"; a checklist line of `definition-checker` |
| kit-keeper | agent `codebase-owner` (changes to the agent kit); the shared-or-project line: guide `claude-md` |
| knowledge-lead | guide `research` ("Look first", "File the result"); its review of results: agent `research-auditor` |
| miss-investigator | guide `bug-learning`, "Level 3 — why did our process miss it?" |
| orchestrator | folded into the flow skill, section "Spawning agents" (most of it was already the flow: approvals, independence, failures, progress) |
| project-manager | dropped: the flow skill holds the task list (`.flow/tasks.json`), the approval stops and `.flow/DECISIONS.md`; its 5-line brief rule is in "Spawning agents" |
| codebase-owner | kept; absorbs the cto's security lens and kit-keeper |
| definition-checker | kept; absorbs the ceo, product and token-keeper plan lenses |
| research-auditor | kept; absorbs knowledge-lead's review of results |
| researcher | kept |
| user-advocate | kept; absorbs qa-explorer |

## Costs and limits

- The old rule "the builder never writes its own tests" is relaxed: the builder writes the failing test and the red-test seal locks it; `codebase-owner` reviews code and tests. Cost: the author of the code also chose what it is tested against, so a blind spot is shared; only the independent review and the seal's lock catch it.
- The builder's effort cannot be fixed in its file (it has no model of its own). The flow passes it if the Agent tool has an effort setting, else it is the first line of the task: followed by instruction, not enforced.
