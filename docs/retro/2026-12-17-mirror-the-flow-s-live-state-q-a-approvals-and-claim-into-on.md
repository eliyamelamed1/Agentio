# Mirror the flow's live state, Q&A, approvals and claim into one 'Flow state' comment on the task's GitHub issue (#108)

- **Date:** 2026-12-17 · **Type:** feature · **Decision:** [0043-a-flow-mirrors-its-state-answers-and-claim-into-one-public-c](../decisions/0043-a-flow-mirrors-its-state-answers-and-claim-into-one-public-c.md)

## Lessons
- Scan text for secrets before you shorten it, never after: a cut token is shorter than the scan's pattern and slips through.
  What happened: decisions lines were cut to 160 characters, then scanned; a ghp_ token at the end lost its tail and 28 of 36 characters would have reached the public comment (security review round 2).
- Anything that sends local data off the machine checks three things before the first write: the owner's off switch read with the same project-then-home fallback as every setting, that the target really is the owner's (anchored host, push permission), and that only the owner's own records are trusted on the way back.
  What happened: round 1 found the off switch never read, the origin regex unanchored, no push check and any stranger's marked comment trusted; round 2 found the home config ignored.
- A hook that spawns a detached writer needs a per-test quiet switch and tests that wait for the writer's result file; otherwise tests race each other's writes.
  What happened: claim and beat tests failed at random until they set AGENTIO_ISSUE_MIRROR=0 per test and waited for .flow/issue.json.

## For the repo's notes
- flow-lib's homeConfigOf is not exported; flow-issue.js keeps a small copy (homeOf). Export it and drop the copy.
- docs/guide.html has a byte cap: every top-level src/scripts/*.js adds a row, so grouped scripts go in a subfolder (src/scripts/board/).

## For the knowledge map
- Fact: issue state now leaves the machine by default (Flow state comment), an exception to decision 0025, with the off switch flow.issueMirror false (decision record of this flow).
- Open question: does the board-pages Action stay under the GITHUB_TOKEN limit as issues grow? Answered by watching its run times and rate-limit errors for a month.

## Hooks
(filled by the fresh pace/hooks agent)
