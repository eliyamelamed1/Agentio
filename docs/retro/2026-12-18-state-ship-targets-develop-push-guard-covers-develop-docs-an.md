# STATE ship targets develop; push guard covers develop; docs and decision (issue 94)

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** [0046-work-lands-on-develop-ship-targets-it-the-push-rule-guards-i](../decisions/0046-work-lands-on-develop-ship-targets-it-the-push-rule-guards-i.md)

## Lessons
- A reviewer asked to find a stale wording gets a full list in its brief: grep the whole repo for the old phrase before the first review and give every hit.
  What happened: "push to main" lived in 7 doc lines; four review rounds each found the next one or two.
- A default that comes from the installer's example config is tested as the common case: when a change starts reading a config key, check what a fresh install puts there and what the remote really has.
  What happened: every installed project names `develop`, so shipping to it would have opened no pull request where origin has only main; only the "try to break it" reviewer saw it.
- After any fix in review, one fresh reviewer writes one clean record for the final code; parts signed for an older version are refused.
  What happened: a record with five signed parts was refused as stale after the last fix, and a sixth reviewer had to consolidate it.

## For the repo's notes
- `src/workflow/README.md` line 9 still says "pushing to main": a kit file outside the plan is refused while a flow is open; it is reworded right after the close.
- A repository settings write (default branch) is refused by the session's GitHub proxy (403); a branch protection write is blocked by the kit's own no-bypass rule. Both go to a browser prompt (issue 126).
- Follow-up: validate `branches.main` and `branches.develop` with SAFE_BRANCH in `flow-ship.js` branchOf; push-main does not see `git push origin @` (both older than this change).
- Issue: Validate configured branch names before they reach git and gh (flow-ship branchOf)

## For the knowledge map
- Fact: from a cloud session, GitHub repository settings cannot be changed (403 "Repository settings writes are not permitted through this proxy"), source: issue 94 flow, 18 Dec 2026.
- Open question answered: where does a finished task's pull request go? To `branches.develop`; main only by the release pull request (this flow's decision record).
