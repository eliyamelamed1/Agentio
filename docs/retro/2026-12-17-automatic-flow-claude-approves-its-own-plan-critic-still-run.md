# Automatic flow: Claude approves its own plan (critic still runs) and runs to Staging without waiting; chosen by a separate command or an interview answer

- **Date:** 2026-12-17 · **Type:** feature · **Decision:** [0041-auto-mode-per-task-plan-or-auto-pick-auto-self-approves-and](../decisions/0041-auto-mode-per-task-plan-or-auto-pick-auto-self-approves-and.md)

1. A self-approval must re-check everything the user's ok checked by looking: that what ships is exactly what was reviewed (a snapshot at the review pass), and that the critic and reviewer were separate agents (strong mode).
   What happened: auto-ok first trusted the review's hash, a weak-mode record, and the loose way's after-review edits; three review rounds each found one more way unreviewed work could reach develop.
2. A user's pick is read only from text no agent could write; where the page the agent built carries it, void the pick on any agent text that could hold it, checked as built (parsed data), not as raw bytes.
   What happened: "Mode: auto" in the pasted answer was forged four ways (a label with a line break, an escaped string, a rewritten questions.json, a second QS line in the title) before the check read the page's own data.
3. A reviewer brief names the exact record format the engine parses and forbids writing any other file.
   What happened: records were refused for "Reviewed: plan .. code ..", nested Skipped bullets without reasons, and a reviewer's /tmp probe files counted as writing the code.
   - Issue: independence guard counts a reviewer's writes outside the project as writing the code

## For the repo's notes
- Auto mode tests must make critic and review records with an agent id (strong mode); helper.js critic()/signedReview() are weak.

## Hooks
- See .flow/HOOKS.json (judged by a fresh agent).
