# Ship refreshes the installed copy (.claude/) itself, so every pull request of a task is green when opened (#107, #138)

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** [0046-state-ship-refreshes-and-commits-the-installed-copy-claude-i](../decisions/0046-state-ship-refreshes-and-commits-the-installed-copy-claude-i.md)

## Lessons
- No option, pro or con on a questions page holds the word "mode": the engine then ignores the mode in the owner's answer, and the owner has to type it again.
  What happened: an option said "New install mode to build and test"; the answer "your picks · Mode: auto" lost its mode and the owner typed `flow auto`.
- In review, spawn code, security and the try-to-break-it reviewer before the first `STATE next`: the round counter moves on without the third, and after round 2 the flow leaves review.
  What happened: the try-to-break-it reviewer was run only in retro, outside the review rounds.
- Engine code that runs a script found in the repo (install.js) runs it only in the folder the session opened (ship's root), never in a folder that only claims to be a home.
  What happened: security round 2 found that a project with its own home config and install.js could be shipped to run that script outside the guard; fixed with a root check and a test.

## For the repo's notes
- A ship test in a home with a project flow open must pass `--project home`: the cli otherwise picks the active project.
