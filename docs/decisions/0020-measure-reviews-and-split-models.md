# 0020 Measure what reviews are worth and what tasks cost; split models by risk

- **Decision:** The engine measures, per lens, its review time, findings by severity, confirmed findings, escapes and yield of critical+high findings per review hour, and per task and in total the estimate against the actual time; every number is the engine's, except the estimates themselves: the planner types them, and they are frozen at plan approval (plan.json cannot change after it). The weekly check turns the table into proposals: add depth (the evals gate decides) or lower it (the owner decides, never applied by an agent), nothing for a change type under 8 flows, and no lowering for a lens with a critical escape in the last 20 flows. Every role gets a context budget (role file + guides it names + its spawn prompt, `contextBudget.roleChars`, held by `node src/guards/context.js --check`). Models: a build runs on Sonnet unless the task is security, guard or installer work (or declares `security: true`, or whose files match `securityPaths` in `team/models.json`: the guards, hooks and installer, whatever the task's kind), which runs on Opus and refuses a card model below it; the main code review is Opus; a narrow re-check Sonnet; a simple check Haiku.
- **Why:** The owner could not tell whether reviews are worth their cost: no escape data, no estimates kept, no per-role context budget. Yield alone rewards a reviewer that finds trivia, so a finding counts as confirmed only with a later change to its file (or a test of it), and escapes (a later bug flow on the same files, a lens failing after it passed, the user's words at the explain stop) sit beside the yield. The kit cannot see CI, so a CI failure counts only when it opens a bug flow. Time per lens is the review phase's work time shared equally by its records: an approximation, said so. A lowering is an owner decision because the data after 8 flows is still small; and while any escape in the last 20 flows has no owning lens (a later bug flow with no category, the user's words at explain) no lowering is proposed at all, since no lens can be cleared. A task with no recorded write has `redFirst: null` and is left out of the share.
- **Rejected:** An agent applying a lowering when the table says so (a bad week would silently thin the reviews); counting findings per hour with no confirmation or escape side; a hard refusal of a plan with no estimate (every plan fixture and chat plan would break; the page and the stats name the gap instead); running the ablation now (designed in `evals/ablation.md`, the owner runs it).
- **Date:** 2026-12-05

## What changed

| item | where |
|---|---|
| per-lens value table, `STATE stats` and the record | `workflow/hooks/flow-timeline.js` (`lenses`), `flow-stats.js` (`lensTable`) |
| weekly value report | `STATE stats --value`, `factory/weekly-check/SKILL.md` |
| estimates on the plan page, kept against the actual per task and in total; `redFirst` per task | `plan-page.js`, `build-page.js`, `flow-stats.js` |
| per-role context budget | `guards/context.js`, `agentio.config.json` |
| ablation eval, design only | `evals/ablation.md`, `evals/ablation-spec.json`, `evals/ablation.js` |
| model split | `team/models.json`, `team/lib.js` (`security: true`), `guards/rules/agent-model.js` reads it |
| tests clean their temp folders | `test/tmp.js` |
