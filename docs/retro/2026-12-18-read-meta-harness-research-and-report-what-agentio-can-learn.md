# Read meta-harness research and report what Agentio can learn to improve itself (report only)

- **Date:** 2026-12-18 · **Type:** research · **Decision:** [0048-agentio-improves-itself-the-meta-harness-way-the-owner-appro](../decisions/0048-agentio-improves-itself-the-meta-harness-way-the-owner-appro.md)

- A research flow that will also change a kit file (code or a test) is opened as a feature flow, or its code part goes to its own flow: in a research flow the guard never opens kit sources, so the planned test could not be written.
  What happened: R3's test file src/workflow/skills/flow/test/retro-predicts.test.js was blocked in the work phase; only the skill text change went through.
  Predicts: no research flow plans a kit code or test file · Check: research flows' plans in later flow-stats list no src/**/*.js files
- A source the result rests on is opened at its arXiv abstract page and its status read before it is cited; an html mirror can hide a withdrawal.
  What happened: the auditor found one judge study possibly withdrawn; the citation was cut to a hedged sentence in round 2 of review.
  Predicts: fewer review rounds spent on source status · Check: review rounds of the next research flows (flow-stats)
- Edits after the first review make it stale: collect all small wording fixes, then ask for one re-review.
  What happened: two one-line fixes made the review stale and cost two more auditor runs.
  Predicts: research flows pass review in at most 2 rounds · Check: review rounds in flow-stats
- Issue: The page press (Mode: auto, answers sent as comments) was not recorded, and a chat question was taken as the answers (#147)

## For the knowledge map

- Measured: summed over the 10 flow-stats records, flow-guard blocks were judged helped 25, friction 136, dead end 8 (docs/meta-harness-2026-12-18.md).
- Measured: docs/flow-runs log.jsonl transcript paths do not survive the session (checked 18 Dec).
- Open: does the Predicts/Check line make lessons checkable? Answered by #145 after 10 flows.
