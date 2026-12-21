# STATE ship sees the base branch's required checks from rulesets too; native auto-merge rule written down (issue 96)

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** none (Decision 0027 was sharpened in place (rulesets count, no merge Action); the same decision, no new record)

## Lessons
- A plan never lists an installed hook copy (`.claude/hooks/**`) as a task file: it cannot change while a flow is open; refresh it from `src/` in its own commit after the flow closes.
  What happened: T1 listed `.claude/hooks/flow-ship.js`; the copy was blocked mid-build and left for after the close.
- While a flow is open, write and edit files with the Write and Edit tools only; an inline script in a shell command (a heredoc with arrows or template text) is read as an unknown file write and blocked.
  What happened: two shell commands with inline node scripts were blocked (the questions answers, the test edit) and redone with Write and Edit.
- A critic or reviewer with no shell (definition-checker) gets the plan hash in its brief; it cannot run `STATE hash`.
  What happened: the first plan critic wrote its record without a hash and a second critic had to sign.

## For the repo's notes
- `rules/branches/<branch>` lists enforced rules only; `Branch not protected` (404) from the protection call is an answer, any other failure is not.

## For the knowledge map
- Fact (looked up 2026-12-17, GitHub API): `develop` has no classic protection and no ruleset, `allow_auto_merge` is on, the default branch is `main`. Until `develop` has required checks, ship leaves auto-merge off for every pull request into it.
- Open question: who protects `develop` with the two required checks (a browser step, the owner's OK). Answered when `rules/branches/develop` or its protection lists them.
