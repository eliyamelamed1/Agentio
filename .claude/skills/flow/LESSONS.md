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
- 2026-12-18 · Agentio · A wording change is swept once: grep the whole repo for the old phrase before the first review and put every hit in the plan; four review rounds each found the next stale line.
- 2026-12-18 · Agentio · When a change starts reading a config key, check what a fresh install puts there (the example config) and what the remote really has: the installer names develop where origin has only main.
- 2026-12-18 · Agentio · After a fix in review, one fresh reviewer writes one clean record for the final code: parts signed for an older version are refused.
- 2026-12-18 · Agentio · A save from a page carries the identity of what the page was built from (a fingerprint), and the server refuses a save that does not match: a page left open over changed data must not save by position.
- 2026-12-18 · Agentio · A process that records itself in a file removes that record on every exit it controls, and whoever reads the record checks the pid is alive.
- 2026-12-18 · Agentio · When a text tells the owner what to type, a test types exactly that after doing only what the text says; a hidden extra step (a page button) is a bug in the text or the code.
- 2026-12-18 · Agentio · A plan never lists an installed hook copy (.claude/hooks/**) as a task file: it cannot change while a flow is open; refresh it from src/ in its own commit after the flow closes.
- 2026-12-18 · Agentio · While a flow is open, write and edit files with the Write and Edit tools only; an inline script inside a shell command is read as an unknown file write and blocked.
- 2026-12-18 · Agentio · A critic or reviewer with no shell (definition-checker) gets the plan hash in its brief; it cannot run STATE hash.
- 2026-12-18 · Agentio · A page kept in a public repo is built in its own mode (one language, no live-only scripts); never commit a copy of the live page.
- 2026-12-18 · Agentio · What the engine commits by itself is scanned with the repo's own scan at write time, on its final path; a file that still fails is dropped and flagged, never pushed.
- 2026-12-18 · Agentio · When a test picks a page's scripts by position, pass new data through an existing script's config instead of adding a script.
