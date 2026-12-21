# Is the code reviewer worth it? (21 Dec 2026)

**Rule set before the runs:** the reviewer stays only if it raises the blind judge's score by at least 5 points with a 95% confidence interval above zero.

**Answer: no.** It finds real bugs, but it did not raise the quality of the result, and it cost more than building the result.

## Test 1: can it find bugs? (planted)

11 bugs planted in two small modules (10 caught by the hidden tests, 1 not), plus 4 clean changes; each reviewed 3 times by `codebase-owner` on Sonnet.
- Bugs found: **33 of 33**, including the one the hidden tests miss.
- Clean changes flagged: 7 of 12. Six of them point at a real gap in the task (`1h30` reads as 30 ms); one only asked for more tests.
- Cost: $2.11 for 45 reviews.

## Test 2: does it improve the result? (before and after, same code)

8 ArtifactsBench tasks, 3 runs each. The kit built each without a reviewer (Haiku); a blind Sonnet judge scored it twice; then the reviewer read it, Haiku fixed what it reported, and the judge scored it again. The difference is the reviewer's effect on the same code.
- Pairs measured: 23 (one fix left no score).
- Reviewer reported a bug in 5 of 24 (for example a quest that soft-locks the game, a timer that is not cancelled on New game).
- Score change, all pairs: **-0.04, 95% CI -1.6 to +1.7**. Where it fixed something: +3, +2, +4, -4.
- Judge noise on unchanged code: SD 4.1 points.
- Cost: review $2.74 + fixes $0.13, against $1.76 to build all 24.

Also seen: in 4 `/flow` runs whose skill told the agent to spawn the reviewer at every tier, it never did.

## Limits

The judge scores what three screenshots and the code show; a latent bug such as a soft-lock after the first quest is real but does not show there. One model per role, 8 tasks. The reviewer is kept on request, not removed from the kit (`src/team/roles/codebase-owner.md`).

Scripts: `method-planted.js`, `method-before-after.js`; bugs: `planted-variants.json`; numbers: `results.json`.
