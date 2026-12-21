# Kit against plain Claude (21 Dec 2026)

**Question.** Does the new core kit cost more or less than plain Claude, and what does each side build?

**Setup.** Same model on both sides (Haiku). Plain: no skill, no hook, no `.claude/`, the task text plus "Test it". Kit: the kit installed (`node install.js`), started with `/flow <task>`, answered `go` to the plan. Time is wall time, cost is API cost of the whole run (`claude -p --output-format json`). Skill version: `claude/lean-tiers` (reviewer only at tier 2). Scripts: `method-visual.js`, `method-tiers.js`; prompts in `prompts/`; all numbers in `results.json`; what each side built in `outputs/`; screenshots in `shots/` (the page the owner read: the artifact "Kit against plain Claude").

## Four visual projects (one run each)

| Project | Time plain / kit | Cost plain / kit | Tokens plain / kit |
|---|---|---|---|
| Snake game | 4:07 / 1:52 | $0.064 / $0.032 | 1713K / 71K |
| Sales dashboard | 4:22 / 4:39 | $0.166 / $0.252 | 2099K / 584K |
| Low-poly fox (three.js) | 4:54 / 2:10 | $0.049 / $0.034 | 1970K / 1023K |
| Mini zoo (three.js) | 5:50 / 4:59 | $0.214 / $0.142 | 2146K / 1392K |
| **All four** | **19:13 / 13:40** | **$0.492 / $0.461** | |

The kit was not slower or dearer here. The one task where it cost more (dashboard) is the one that triggered the tier 2 reviewer on Sonnet: $0.195 of its $0.252.

What differs in the screenshots: both snake games are complete and alike; the dashboards differ in design (plain stacks revenue by region, the kit shows one series and the table higher up); the kit's fox is easier to read; plain's zoo looks better at first glance (all three animals visible, buttons), while in the kit's zoo the fox enclosure is cut off at the bottom of the first view. Click-to-zoom and info cards were not tested for either.

## Small tasks by tier (two invented tasks, hidden tests)

All 8 runs passed all hidden tests (11 of 11). Kit installed but not invoked (tier 0): cost ×1.5 to ×1.9 of plain. `/flow` (tier 1): ×1.2 to ×1.4 in cost, ×1.2 to ×1.4 in time. One run took 753 s (an outlier). Before the reviewer was limited to tier 2, a tier 1 `/flow` run cost ×8 of plain, 64% of it the reviewer on Sonnet.

## A large task (todo manager, 9 commands, old skill with the reviewer)

Plain 232 s, $0.089, 65 tests; kit 306 s, $0.284, 60 tests. Both completed every command.

## How far to trust it

One run per cell, few tasks, one model; runs differ by chance as much as by kit. Quality is the screenshots and my reading of them, plus hidden tests on the two small tasks (all pass, so they do not separate the sides). No blind judge ran. For a conclusion, use a slice of ArtifactsBench (a public benchmark with rendered artifacts and an LLM judge) with several runs per side.
