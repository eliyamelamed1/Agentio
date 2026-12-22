---
name: flow
description: Interview and plan until the owner types go, then work alone to the end. Start it unasked for a change over several files, a risky or unclear one, research, design; /flow. Not for quick questions or a one-file change.
---

# /flow

Interview, plan, wait for "go", then work alone to the end. After "go": no stops, no questions, no mode pick, no scope rules.

Commands (run from the repo root): `node src/core/cli.js <verb>`

| Verb | Use |
|---|---|
| `start "<task>"` | Open the task. Phase: interview. A card already approved: `start "<task>" --issue N` begins in build. |
| `tier <files> <risk yes\|no> <clear yes\|no> [steps]` | Task tier 0/1/2 from fixed rules. Say it in the plan. |
| `next` | Move to the next phase: interview, plan, build, ship. Leaving plan needs the owner's "go". Leaving build measures the changed files; the tier only goes up, and it says so. |
| `status` | Print the phase line. |
| `done` | Close the task; logs tier and minutes. |
| `report` | Anonymized numbers of the log (counts and medians, no text) to `.agentio/report.json`. Each run is also appended to `.agentio/reports.jsonl` (kept locally until the private repo exists). Nothing is sent. |
| `send` | The archive to the telemetry repo and branch (`telemetry` in agentio.config.json; branch `telemetry`, never main or develop); without a repo, nothing leaves. |

## Before "go"

0. A clear task with no risk, of any size: no interview, no plan. `start "<task>" --approved`, then work as below (decision 0060: interview and plan did not raise quality and cost 47% more). Interview and plan only when the task is unclear or risky.
1. `start`. Read `docs/VISION.md`, `docs/README.md` and `docs/decisions/INDEX.md`: never ask what is decided. Research first checks `docs/research/INDEX.md`.
2. Interview: ask only what the repo and the docs cannot answer. Few, concrete questions.
3. Plan: goal, files, tests, risks, tier. Short. Docs may change; project files may not.
4. Stop. The owner types `go` as the whole message. Nothing else counts.

## After "go"

Work alone to the end: tests first for logic, build, run only the tests of the files you changed until green (the full suite is GitHub's), commit, push the task branch. Decide unclear points yourself and write the choice in the commit or a decision record. Never ask the owner, never wait. Before `done`, write down what you decided without being asked: one record in `docs/decisions/` for every session, always, whatever the task: the Decision line is the session's one-line tl;dr, then a `## Decisions` section with every choice made, one line each (a bug: the fix and its cause) (Decision, Why, Rejected, Date, Status: Draft|Approved|Superseded by NNNN, Depth: path to the research doc, eval run or commit with the full detail, or "none"; then `node src/scripts/decisions.js --write`), and for research a document in `docs/research/` with its line in the index. A task that came from a board issue closes it: when its work is merged, comment one line with what was done and close the issue (`gh api`), unasked. Then `done`.

The hook blocks five things only: secrets and env files, push to main or develop, force push, deleting the root, skipped tests or a bypassed git hook. If one blocks, take the safe way round it; do not retry the same call.

## Roles (fresh agents, never the one that wrote the work)

- No code reviewer by default: run the changed tests and read your own diff once. Spawn `codebase-owner` only when the owner asks (it found real bugs, but did not raise the result's quality: decision 0057).
- Every tier, before `done`: run the result itself once and look at what it does (run the command with a real example; open the page and take a screenshot at desktop and phone width). Tests passing is not the result. Tier 2 and anything the owner will see on a screen: also spawn `user-advocate` to use it as a user would.
- A research task: `researcher` answers, `research-auditor` checks every claim before `done`.
- A change the owner will see on a screen: `user-advocate` clicks through it first.

Open a pull request or merge only when the task says so.
