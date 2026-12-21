# Stage pages from one component library: interview groups, certainty, build page, shared nav/foot; fix PR 103 red test

- **Date:** 2026-12-17 · **Type:** feature · **Decision:** [0042-stage-pages-are-built-by-code-from-one-set-of-parts-in-the-a](../decisions/0042-stage-pages-are-built-by-code-from-one-set-of-parts-in-the-a.md)

## Lessons
1. A reviewer's brief copies the engine's record format word for word: the 4 header lines with the bare role (`Reviewer: codebase-owner`, never a suffix), and every `## Skipped` line with "— reason:".
   What happened: a "(security)" suffix and Skipped lines without "— reason:" made the engine refuse two finished reviews; 3 extra reviewer runs.
2. A reviewer runs no shell command with `<` or `>` in it, even inside quotes: the guard reads it as a file write and refuses the review as "wrote the code".
   What happened: a security probe with `<wake reason=...>` in a node string was logged as a write, so a clean PASS review was refused.
   - Issue: Guard counts a quoted < or > in a shell command as a file write
3. On a phone, a pinned page bar is its own flex row in a one-screen-tall page where only the content scrolls; never `position:sticky` over the content.
   What happened: a sticky foot broke a locked test ("the bar never covers a control"), and a sticky chat input covered the copy box at 390 px.

## For the repo's notes
- Page goldens change with any look.css edit: refresh with `UPDATE_GOLDEN=1` on the five parts tests, then diff the goldens before commit.

## For the knowledge map
- Measured: the interview page sends answers through artifact comments; the exact wake envelope of a comment is still a guess (NOTES T10), now fail-closed (a comment never approves). Open: confirm on the first real send.

## Hooks
- See .flow/HOOKS.json (judged by a fresh agent).
