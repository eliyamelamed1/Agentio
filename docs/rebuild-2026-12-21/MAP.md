# Rebuild map: what stays, what goes (proposal, step 1)

Owner decision, 21 Dec: rebuild the workflow and hooks from the start in this same repo. After the owner approves a task, the agent runs it alone to the end: no stops, no scope rules, no mode pick per task. Docs, research and comparison results stay.

Status: PROPOSAL. Nothing is deleted until the owner approves this table. Sizes are lines of JS counted on 21 Dec.

## Keeps as it is (knowledge and measurement)

| Path | Why |
|---|---|
| `docs/decisions/` (54 records), `docs/retro/`, `docs/flow-stats/`, `docs/flow-reports/` | the repo's memory |
| `docs/ablation-2026-12-20/` results (the report is already removed), `docs/flow-vs-prompt-2026-12-16.*`, `docs/meta-harness-2026-12-18.md`, `docs/hooks-effectiveness-2026-12-14.md` | what the comparisons showed |
| `GLOSSARY.md`, `docs/README.md` (vision) | shared words and direction |
| `src/evals/` | needed to prove the new kit is not worse than plain |
| `src/guides/` (how-to guides), `src/vendor/` | skills that help |
| `src/factory/` (cards, risk tiers, trackers) | kept by the owner's decision |
| `src/scripts/board/`, `decisions.js`, `facts-scan.js`, `proposals.js`, `retro-issues.js`, `retro-review.js`, `flow-reports.js`, `vendor.js`, `install/` | board, records, privacy scan |

## New small core (written fresh, a few hundred lines)

| New piece | Replaces |
|---|---|
| One state file: phase, approved yes/no, task tier | `flow-state.js`, `flow-lib.js`, `flow-cmds.js`, `flow-home.js` |
| One prompt hook: prints the phase, nothing else | `flow-turn.js`, `flow-turn-user.js`, `flow-statusline.js` (kept if tiny) |
| One safety hook, five rules only: secrets and env files; push to main or develop; force push; deleting the root; skipping tests or a git hook | `flow-guard.js`, `src/guards/` (`secrets.js` and `prepush.js` kept and reused) |
| Approval handoff: a card moved to Approved starts the task and it runs alone to Staging | `flow-approve.js`, `flow-mode.js`, `flow-press.js`, `flow-said.js`, `flow-owner.js` |
| Ship: branch, pull request, merge when green | `flow-ship.js` (kept, trimmed), `flow-parts.js` (size split dropped) |
| Telemetry: tier, time, tokens, result; numbers to the anonymized report, raw traces to the private traces repo | `flow-timeline.js`, `flow-stats*.js`, `flow-report*.js` (reused) |
| Task tier 0/1/2 | `flow-tier.js` (kept) |

## Goes (the rules that slow the work)

| Group | Files |
|---|---|
| Sealing and locks | `flow-seal.js`, `flow-unlock.js`, `flow-witness.js`, `flow-stamp.js`, `flow-proof.js` |
| Scope rules | `flow-extra.js`, `flow-loose*.js` (4 files), `flow-match.js`, `flow-paths.js`, `flow-tree.js`, `flow-shell.js`, `flow-script.js`, `flow-roles.js` |
| Plan control | `flow-replan.js`, `flow-park.js`, `flow-supervisor.js`, `flow-readable.js`, `flow-pace.js`, `flow-compact.js` |
| Guard machinery | `src/guards/context.js`, `firings.js`, `independence.js`, `receipts.js`, `rules/`, `rules-off.js`, `layers.json` |
| The 234-item guide and its enforcement table | `src/scripts/guide*.js`, `guide-enforcement.json`, `docs/guide.html`, their tests |
| Tests on wording and sizes | the size and doc-wording tests |

## Undecided (owner to say keep or go)

- `flow-serve.js` (local interview page server), `flow-screens.js`, `flow-mutate.js` (planted-bug check), `flow-format.js`.
- `agentio-packs*.js` (project packs), `flow-usage.js`, `flow-retro-log.js`.
- One fresh reviewer per task: kept as a plain step, with no signing and no record checks.

## Order

1. This table, approved.
2. Core on a new branch; the old kit tagged first.
3. Move: tiers, telemetry, board handoff, weekly check.
4. Measure with `src/evals/`: new kit against plain Claude on the same tasks.
5. Delete the old workflow, hooks and guard machinery.
