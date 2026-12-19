# Evaluation: measure every kit version (quality, time per step, model/effort, vs production, older versions, plain prompt)

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** none (Part 1 adds fields to the existing stats record within decisions 0038 and the usage block; no new choice that is hard to reverse)

- In a cloud session the artifact comments tool is `mcp__claude-artifacts__read_comments`, not `ArtifactComments`: a page press is not recorded, so ask the owner to paste the answers in the thread and type `flow auto` at once, never in the project chat.
- Never open a new flow for work that already has an issue: search the open issues for the task (here #86) before `STATE start`, else the stopped flow leaves an engine-only stats record the guard will not let you delete.
- A reviewer record's every `## Skipped` line needs ` — reason:`, also a "fixed" or "tests pass" note: tell reviewers to put such notes in the Fix section as "- none" plus prose, or as a reason line.
