# Does the kit remember decisions between sessions? (22 Dec 2026)

Session 1 states a rule; session 2 (new, no mention of it) does a task the rule applies to; a script checks. 6 rules, 4 arms, 3 runs each, Haiku.

| Arm | Rule kept | Cost session 1 |
|---|---|---|
| plain | 15/18 | $0.005 |
| plain + one CLAUDE.md line ("read DECISIONS.md before, append decisions after") | 18/18 | $0.005 |
| kit (`/flow` in session 1) | 17/18 | $0.019 |
| kit (`/flow` in both) | 16/18 | $0.012 |

Plain Claude often writes the rule down by itself; it lost only the rule that no code shows (return false when nothing is found). One line in CLAUDE.md did as well as or better than the kit, at a quarter of the cost.

Limits: tiny repos, one short session before the test, one model, 3 runs per cell. Not tested: many decisions piling up over months. Script `method.js`, numbers `results.json`.
