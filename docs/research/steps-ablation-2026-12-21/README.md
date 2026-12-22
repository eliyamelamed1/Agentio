# Which kit steps raise quality? (21 Dec 2026)

Same 8 ArtifactsBench tasks, 3 runs each (24 per step), Haiku builds, blind Sonnet judge (0 to 100). Rule set before: a step stays by default only with +5 points and a 95% CI above zero.

| Step | Score change | 95% CI | Cost over the 24 |
|---|---|---|---|
| Interview and plan (`/flow` with go, against building at once) | -2.5 | -8.5 to +2.1 | +$0.88 on $1.89 (+47%), +38% time |
| Run the result and fix (Playwright screenshots) | +2.1 | +0.6 to +3.7 | $0.83 |
| `user-advocate` uses it, then fix | +3.1 | +1.5 to +4.8 | $4.84 |

None reached +5. The result run and `user-advocate` give a small real gain; interview and plan none. The owner kept `user-advocate` (tier 2 and visible changes); the flow skips interview and plan unless the task is unclear or risky (decision 0060). The code reviewer was dropped earlier (decision 0057, `../review-ablation-2026-12-21/`).

Limits: one model per role, 8 tasks, a judge with about 4 points of noise on unchanged code. Script `method.js`, numbers `results.json`.
