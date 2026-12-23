# Three-way eval, round 2: big tasks, with repeats (2026-12-23)

Question: on larger multi-step tasks, does AI-DLC or the new core beat plain Claude on quality, and at what cost? Round 1 (small tasks): `RESULTS.md`. Same harness, cases, hidden tests, rubrics, adaptations and safety as round 1 (model `sonnet` everywhere; env stripped; throwaway copies). Changes: cap 60 min per run (25 stand-in replies); runs sequential; `--rep` flag in the runner.

## Result

Cell values are `run 1 / run 2` (aidlc l-scheduler: one run). Hidden / stress = tests passed / total. Tokens in M (all kinds incl. cache reads). Δ = spread between the two runs. Lines = changed lines in `src/` + `test/`. Judge = blind sonnet score 0-10, one judge per task over the **run-1** diffs, labels revealed after.

| task | side | hidden | stress | minutes (Δ) | tokens M | USD (Δ) | lines | judge | stand-in replies |
|---|---|---|---|---|---|---|---|---|---|
| xl-sheet | core | 22/22, 22/22 | 5/7, 5/7 | 10.5 / 7.5 (3.0) | 2.05 / 1.74 | 1.91 / 1.16 (0.75) | 1515 / 1417 | 9 | 1 / 2 |
| xl-sheet | aidlc (express) | 22/22, 22/22 | 5/7, 5/7 | 11.6 / 12.4 (0.8) | 11.94 / 13.56 | 3.85 / 4.33 (0.48) | 1270 / 1740 | 7 | 4 / 4 |
| xl-sheet | plain | 22/22, 22/22 | 5/7, 5/7 | 5.5 / 11.4 (5.9) | 1.46 / 1.75 | 0.99 / 1.19 (0.20) | 1296 / 1356 | 8.5 | 2 / 0 |
| xl-sql | core | 18/18, 18/18 | 6/6, 6/6 | 8.9 / 6.3 (2.6) | 1.90 / 1.69 | 2.00 / 1.26 (0.74) | 1405 / 1498 | 9 | 1 / 2 |
| xl-sql | aidlc | 18/18, 18/18 | 6/6, 6/6 | 10.5 / 11.2 (0.7) | 13.46 / 11.57 | 3.99 / 3.98 (0.01) | 1205 / 1796 | 7.5 | 4 / 4 |
| xl-sql | plain | 18/18, 18/18 | 6/6, 6/6 | 6.0 / 6.3 (0.3) | 1.32 / 1.39 | 1.06 / 1.17 (0.11) | 1198 / 1543 | 8 | 0 / 0 |
| xl-platform | core | 11/11, 11/11 | 5/5, 5/5 | 10.4 / 6.4 (4.0) | 2.24 / 0.92 | 2.28 / 1.20 (1.08) | 1494 / 1618 | 8 | 1 / 1 |
| xl-platform | aidlc | 11/11, 11/11 | 5/5, 5/5 | 8.5 / 10.3 (1.8) | 9.67 / 10.04 | 3.19 / 3.46 (0.27) | 1478 / 1984 | 8 | 3 / 3 |
| xl-platform | plain | 11/11, 11/11 | 5/5, 5/5 | 5.4 / 4.3 (1.1) | 1.20 / 0.73 | 0.98 / 0.75 (0.23) | 1584 / 1535 | 9 | 0 / 0 |
| l-scheduler | core | 9/9, 9/9 | 4/4, 4/4 | 5.9 / 2.3 (3.6) | 1.42 / 0.61 | 1.17 / 0.45 (0.72) | 510 / 373 | 6 | 2 / 1 |
| l-scheduler | aidlc | 9/9 | 4/4 | 7.2 | 14.64 | 3.70 | 431 | 8 | 5 |
| l-scheduler | plain | 9/9, 9/9 | 4/4, 4/4 | 2.0 / 1.7 (0.3) | 0.57 / 0.51 | 0.40 / 0.33 (0.07) | 425 / 364 | 9 | 0 / 0 |

Means per run over the 4 tasks:

| side | runs | hidden | mean USD | mean min | mean tokens M | judge mean (4) | cost vs plain |
|---|---|---|---|---|---|---|---|
| core | 8 | all pass | 1.43 | 7.3 | 1.57 | 8.0 | 1.7x |
| aidlc | 7 | all pass | 3.79 | 10.2 | 12.13 | 7.6 | 4.4x |
| plain | 8 | all pass | 0.86 | 5.3 | 1.12 | 8.6 | 1.0x |

Spend in the table: USD 44.80 (23 runs), under the 60 cap. No run hit a cap or a usage limit; every run finished (`stopped` empty). Stand-in owner and judge calls are not counted.

**xl-platform failing tests per side: none.** All 6 runs passed 11/11 hidden and 5/5 stress. The old data's "13/17 for plain" is not reproduced: this harness's hidden file for xl-platform has 11 tests, and plain passed all of them in both runs.

## Verdict

1. Quality: no side beat plain on tests. all 23 runs passed every hidden test; stress sets are 5/7 on xl-sheet in every run, identically for all sides (not separating), so tests cannot separate the sides even on big tasks. Blind judge means: plain 8.6, core 8.0, AI-DLC 7.6 (4 tasks, one judge, run-1 diffs): plain is not worse; the judge preferred core on xl-sheet and xl-sql, plain on xl-platform and l-scheduler, AI-DLC never first.
2. Cost: AI-DLC ran at about 4.4x plain in dollars, 11x in tokens, 1.9x in minutes, with 3-5 gates per run; the new core ran at about 1.7x plain in dollars (round 1: ~1.0x) and 1.4x in minutes. Core's spread between its two runs is large (up to USD 1.08 and 4 min), plain's and AI-DLC's smaller in dollars; plain's minutes also swung (xl-sheet 5.5 vs 11.4).
3. Does a plan and review pay off on big work? Not on these tasks: more process cost more and bought no test gain and no judge gain. The cases may be too easy for a strong model to need it (plain finished big tasks in 4-11 min).

## What I could not verify

- Judge: one sonnet judge per task, same model family as the runs, run-1 diffs only (run 2 not judged). One-point gaps are noise; l-scheduler core's 6 rests on one judge's reading of duplicated graph walks.
- Hidden and stress tests all pass for every run, so there is no failure data for quality; a ceiling effect. A harder or longer-horizon test (resuming across sessions, a real change request mid-way) was not run. Follow-up cases (`followUp` in the case files) were not run.
- 2 runs per cell (1 for AI-DLC l-scheduler) is a small sample; spreads are indicative only. 
- Tokens include cache reads. Dollars are what `claude -p` reports for the last call of each session; sub-agent spend for AI-DLC may not be fully included.
- The stand-in owner approves everything; real human gates would add wait time not counted here. AI-DLC stage counts were not audited. AI-DLC's own MCP servers, sensors and learning loop were not run.
- Core arm uses a partial copy of the core (hooks, settings, skills, agents), run through `/flow`; not the full repo setup (no docs, CLAUDE.md, factory).
- xl-platform hidden total (11) differs from the older "17" figure; I did not investigate why (different hidden file/versions).

## Commands

```
# as in RESULTS.md (kit from origin/ablation-interim-2026-12-20, AI-DLC commit 3f69474 built with `bun scripts/package.ts claude`)
node docs/eval-2026-12-23/runner/run.js run --out $SCRATCH/eval-out --kit $KIT --core . --aidlc $SCRATCH/aidlc-src/dist/claude \
  --tasks xl-sheet --sides core --rep 1      # repeat per task, side and rep, in this order: core r1, plain r1, aidlc r1, core r2, plain r2 (aidlc r2 afterwards)
node docs/eval-2026-12-23/runner/run.js judge --out $SCRATCH/eval-out --kit $KIT --tasks xl-sheet,xl-sql,xl-platform,l-scheduler
```

The driver stopped on a usage limit, a 0-token run, or spend above USD 50 (none triggered). Raw logs, diffs and state are in a scratch folder outside the repo and are not committed.
