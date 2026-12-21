# Slim the kit to 3 tiers (0/1/2) keeping factory cards and risk tiers; add local telemetry and propose-only weekly improver

- **Date:** 2026-12-20 · **Type:** refactor · **Decision:** [0052-three-task-tiers-rules-propose-owner-confirms](../decisions/0052-three-task-tiers-rules-propose-owner-confirms.md)

## Lessons
1. A plan that adds text to the always-loaded no-flow line checks the two size tests first (independence.test.js: 520 characters; project-packs: 6520 always-loaded); the caps live in those tests, not in the config, and the line had no slack.
   What happened: the plan said "raise the cap in both configs"; the longer line failed two tests the verify run did not cover (it ran only the flow's own test files), and code review found it.
   Predicts: no later plan promises to raise a cap it has not measured · Check: the plan critic's missed-files list names the size tests when a hook line changes.
2. A plan never lists a file that checks the work (build-page.js, agentio.config*.json); a task that needs one parks that point at the plan stage.
   What happened: the real plan page could not receive the tier because build-page.js is refused as an extra file; one line is left for the owner in LATER.md.
   Predicts: fewer plan items that end as accepted gaps · Check: `extras` and parked points on the result page of the next flow.
3. A file written for the owner in a public repo goes through `node src/scripts/facts-scan.js` before it is committed (English only).
   What happened: the Hebrew ablation report was committed and pushed in this session and fails the scan; the security review caught it.
   Predicts: no scan failure from a file the agent wrote · Check: `node src/scripts/facts-scan.js` exits 0 on the next flow's branch.

## For the repo's notes
- The no-flow hook line is at its size limit; any new text there must be paid for by shortening another sentence.
- `STATE tier` takes `<files> <risk> <clear> [steps]` with yes/no, high/low and clear/unclear words.

## For the knowledge map
- Measured: the task tier part 1 needed 3 plan-critic rounds and 2 code-review rounds (source: this flow's timeline).
- Open question: should the hook compute the task tier itself instead of taking `--tier N` from the agent (the security review: a risky task can be labelled tier 0)? To be answered before part 2 lets a tier lower any review.
- Open question: where should the tier rules' risk flag come from (the card's risk tier, or a path list)?
