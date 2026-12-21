# ArtifactsBench slice: kit against plain Claude (21 Dec 2026)

**Question.** On public tasks with a blind judge, does the kit build better, faster or cheaper than plain Claude?

**Setup.** 8 medium tasks drawn at random (seed 7) from [ArtifactsBench](https://github.com/Tencent-Hunyuan/ArtifactsBenchmark): 6 games, 2 education web apps. Both sides Haiku. Plain: the task plus "one self-contained index.html, test it". Kit: installed, `/flow <task>`, then `go`. Each result was screenshotted three times (at load, after key presses and clicks, 3 s later) and scored by a blind Sonnet judge on the task's own 10-item checklist (0 to 100). Our judge setup is simpler than the benchmark's own, so the scores are not comparable to its leaderboard. Script: `method.js`; all numbers: `results.json`.

| Task | Class | Plain score / time / cost | Kit score / time / cost |
|---|---|---|---|
| 45 | Shooting | 78 / 478 s / $0.217 | 79 / 434 s / $0.370 |
| 60 | Sports | 80 / 573 s / $0.279 | 71 / 291 s / $0.157 |
| 88 | Role-playing | 59 / 172 s / $0.038 | 63 / 224 s / $0.056 |
| 213 | Puzzle | 60 / 133 s / $0.032 | 61 / 177 s / $0.126 |
| 1066 | Education | 61 / 228 s / $0.056 | 60 / 183 s / $0.048 |
| 1121 | Action/Rhythm | 73 / 446 s / $0.250 | 62 / 327 s / $0.238 |
| 1474 | Education | 54 / 219 s / $0.027 | 50 / 167 s / $0.033 |
| 1538 | Casual | 73 / 216 s / $0.046 | 76 / 192 s / $0.044 |
| **Mean / total** | | **67.3 / 41 min / $0.95** | **65.3 / 33 min / $1.07** |

Within 3 points counts as a tie: plain 3, kit 2, tie 3. Judge cost $2.16.

**Conclusion.** On this slice the kit does not build better: the mean is 2 points lower, inside the noise of one run per task. It was 19% faster and 13% dearer. The one task where the tier 2 reviewer ran (213) cost four times plain for one point.

**How far to trust it.** One run per side, 8 tasks, one model, an LLM judge whose own flip rate we did not measure here. A 2-point mean difference on 8 tasks is not a result. To decide, rerun with 3 runs per side and the judge order swapped.
