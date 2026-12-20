# Ablation eval - INTERIM results (2026-12-20)

Status: experiment still running when this was saved (usage limit). One run per cell, so small differences are noise. No final report yet.
Raw logs are in `logs/`. Runs with 0 tokens are invalid (usage limit), ignore them. Research notes in `research-notes/` are hypotheses from web summaries, not verified facts.

Sides: plain (no skills), lean (small simplified kit), leanr (lean + separate code-reviewer agent), agentio (full kit), peer (zbite kit), skills (plain prompt + Agentio skills), agentio-nd (Agentio without domain skills).
Cell = hidden tests passed, minutes, cost in USD (subscription, so tokens and minutes matter most).

| task | plain | lean | leanr | agentio | peer (zbite) |
|---|---|---|---|---|---|
| h-intervals | 11/11, 2m, 0.22 | 11/11, 2m, 0.27 | 10/11, 7m, 1.06 | 11/11, 18m, 4.83 | 11/11, 14m, 0.35 |
| h-pq | 11/11, 2m, 0.24 | 11/11, 2m, 0.30 | 11/11, 2m, 0.37 | 11/11, 30m, 7.09 | 11/11, 2m, 0.32 |
| h-router | 11/11, 1m, 0.22 | 11/11, 2m, 0.34 | 11/11, 7m, 1.16 | 10/11, 14m, 3.46 | 11/11, 2m, 0.26 |
| h-semver | 7/7, 3m, 0.41 | 7/7, 2m, 0.41 | 7/7, 4m, 0.74 | 7/7, 29m, 4.57 | 7/7, 2m, 0.38 |
| h-regex | 12/12, 2m, 0.31 | 12/12, 42m, 3.19 | 12/12, 4m, 0.68 | 12/12, 91m, 16.62 | 12/12, 4m, 0.59 |
| xl-sql | 18/18, 5m, 0.69 | 17/18, 6m, 1.01 | 17/18, 8m, 1.30 | 18/18, 75m, 13.73 | not finished |
| xl-sheet (repeated) | 30/30 in all runs, 10-29m, 1.6-2.9 | 30, 29, 30 of 30, 13-26m, 1.9-2.8 | 29, 30 of 30, 19-23m, 2.8-2.9 | 30/30, 81m, 16.7 (first eval) | 30/30, 10m, 1.77 |
| xl-platform (17 tests) | 13/17, 9m, 1.51 | 12/17, 10m, 1.81 | 12/17, 11m, 2.05 | not finished | 13/17, 9m, 1.60 |

Other: skills arm h-pq 11/11 0.26, h-router 11/11 0.45 (plain-like cost). agentio-nd h-pq 11/11, 24m, 3.67.
Blind judges (2 tasks only): h-regex and xl-sql preferred agentio over plain; leanr vs plain tie on xl-sql.

Provisional reading: hidden-test quality is about equal across sides; full Agentio costs 10-50x plain in tokens/time; skills alone are not what makes it heavy; judges may still prefer Agentio code. Not conclusive.
Not yet done: retro test, remaining judge rounds, non-code metrics (presentation, understanding, steering), guard inventory, final report.
