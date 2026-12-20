# 0052 Three task tiers: rules propose, owner confirms

- **Decision:** A task has a task tier 0, 1 or 2, given by fixed rules (STATE tier: files, risk, clarity, steps), not by the agent's judgement; risk, an unclear task or 3 or more files is tier 2.; STATE start saves the tier and its reason (--tier N --why text) in the state and the timeline, and the result page shows it; in part 1 it changes no phase, review or approval.; The word tier alone means two things: the task tier and the factory card's risk tier; the pages and the glossary say Task tier and Risk tier.
- **Why:** The experiment found the same hidden-test results at 10-50x the time for the full flow, so depth must come from rules that can be repeated and measured. Part 1 only records and shows the tier, so nothing can be bypassed yet; lighter phases, the log and the traces repo are later parts.
- **Rejected:** The agent judging the tier alone: not repeatable, cannot be measured; Changing the phases in the same task: over the 60 minute and 400 line limit, and hard to undo; A new separate log for the tier: the existing stats and timeline already hold the flow's record
- **Date:** 2026-12-20
