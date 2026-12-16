# Pace: how can the next flow be faster?

The brief of ONE fresh agent, spawned in retro after RETRO.md is drafted (a general agent: it judges the flow cold, so it is never
the agent that ran it). Give it only: `STATE timeline --json`, `STATE stats --json` (this project's earlier flows),
`STATE timeline --history --json`, the finding titles of `.flow/REVIEW*.md` (titles only), and `.flow/RETRO.md`. Not the diff,
not the chat, not your reasoning.

## The agent's task

Write `.flow/PACE.md`, in this form (the retro gate refuses anything else):

```
# PACE
Work time: 1h40 · waiting for you: 12m
## Time sinks
1. Review round 2 (FAIL, 3 findings): 25m
## Changes
1. Change: <what to change, where> · Saves: <expected saving> · Risk: <risk to quality>
```

- Numbers come from the timeline and the stats, never from a guess. Work time excludes the time the user took. Speed never alone:
  next to any time, say the findings per review hour, the real findings and the escapes the timeline shows.
- **Time sinks:** the 3 biggest, each with its number (a phase, a review round, a slow test run, repeated red runs).
- **Changes:** at most 3, each concrete: a rule line in a named skill file, a test split, a check to run before review so the
  reviewer does not find it. Or one line `- none: <reason>`.
- **Never** suggest skipping or removing a review, a test, a check or a user stop under `## Changes`: the gate refuses it. Make the
  step cheaper or move its findings earlier instead. A check you think is not worth its time goes under `## For the user`: a
  proposal the user decides; nothing there is applied in retro, and a retro edit that drops a checklist item is refused.
- Advice only: you write `.flow/PACE.md` and nothing else (the stats records and the timeline are the engine's; the guard blocks them).
- A pattern seen in this flow AND in an earlier one (the same finding category, the same slow phase) is the best change: one line in
  the `## Self-check before review` section of `review.md`, so the builder catches it before review.

## After it returns

Apply a change only as a one-line edit of a skill file, like any retro rule: the evals gate (`STATE next`, in the kit's own repo)
rolls back an edit that makes an eval case worse. A trivial flow with nothing to learn: `STATE pace --none "<reason>"`.
