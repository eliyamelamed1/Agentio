# Lessons

One line per lesson: date · repo · the rule. Read at the start of every flow. Written by the retro phase.
- 2026-12-04 · Agentio · A plan promised six parts and one had no task; a critic missed it because it was asked to find problems in the text, not to check that every promise has a task. Coverage is checked by the build (delivers ↔ covers) and is the critic's first step.
- 2026-12-04 · Agentio · Renaming or merging a task can hide what it used to cover. After any rename, rerun the coverage check.
- 2026-12-04 · Agentio · The author writes the reviewer's brief, so the reviewer inherits the author's blind spots. A review brief starts from the user's words, and names what to count, not only "find problems".
- 2026-12-16 · Agentio · When a problem shows up, find and fix the root cause, not a small patch that works around it. A workaround hides the problem and it comes back; if the root cause is out of reach (a blocked setting, someone else's code), say so and open an issue for it.
- 2026-12-16 · Agentio · The owner wants the least effort: when something cannot be done from the session (a repo setting, a browser step, someone else's system), never hand them a to-do. Write a self-contained handoff prompt for Claude in the browser (Claude in Chrome or Claude on the web) that does every step itself and asks the owner only for the final confirm click, and put it in the task. Try every way to do it from here first.
- 2026-12-17 · Agentio · A reviewer's brief copies the engine's record format word for word: the 4 header lines with the bare role (`Reviewer: codebase-owner`, no suffix), and every `## Skipped` line with "— reason:".
- 2026-12-17 · Agentio · A reviewer runs no shell command with `<` or `>` in it, even inside quotes: the guard logs it as a file write and refuses the review.
- 2026-12-17 · Agentio · On a phone, a pinned page bar is its own flex row in a one-screen-tall page where only the content scrolls; never position:sticky over the content.
- 2026-12-18 · Agentio · A plan never lists an installed hook copy (.claude/hooks/**) as a task file: it cannot change while a flow is open; STATE ship refreshes it from src/ in its own commit after the flow closes (issue 107), never by hand.
- 2026-12-18 · Agentio · While a flow is open, write and edit files with the Write and Edit tools only; an inline script inside a shell command is read as an unknown file write and blocked.
- 2026-12-18 · Agentio · A critic or reviewer with no shell (definition-checker) gets the plan hash in its brief; it cannot run STATE hash.
- 2026-12-18 · Agentio · No option, pro or con on a questions page holds the word "mode": the engine then ignores the mode in the owner's answer.
- 2026-12-18 · Agentio · In review, spawn code, security and the try-to-break-it reviewer before the first STATE next: the rounds move on without the third.
- 2026-12-18 · Agentio · Engine code that runs a script found in the repo (install.js) runs it only in the folder the session opened, never in one that only claims to be a home.
