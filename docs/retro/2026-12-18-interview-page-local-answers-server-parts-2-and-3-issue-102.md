# Interview page: local answers server, parts 2 and 3 (issue 102)

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** [0049-a-local-server-saves-the-interview-page-s-answers-and-chat-t](../decisions/0049-a-local-server-saves-the-interview-page-s-answers-and-chat-t.md)

## Lessons
- A save from a page carries the identity of what the page was built from, and the server refuses a save that does not match. What happened: the page saved answers by position, so a page left open while the questions were rebuilt saved answers under other questions; only the third reviewer, asked to break each agreed line, found it.
- A process that records itself in a file removes that record on every exit it controls, and whoever reads the record checks the pid is alive. What happened: the server left serve.json behind when it stopped by itself, so a background wait never ended and a later stop could signal a reused pid.
- When a text tells the owner what to type, a test types exactly that after doing only what the text says. What happened: the page and the engine said "type flow auto when done", but the answers were taken only if a page button had been pressed; no text named the button and no test walked the path as written.

## What else happened
- The engine took the owner's question at the questions stop ("can't you read the answers yourself?") as the answers to the page.
- An orchestrator opened sub-sessions with the repository URL in lower case; they started outside the repo and the hooks did not load. The exact URL case fixed it.
- Part 2 came to 627 changed lines against the 400-line cap of a part (about half of it tests).
- A pull request could not be merged by the agent while a flow was open (raw merge is blocked; ship refuses with a flow open).
- Issue: A message at the questions stop that is a question (ends with "?" and holds no label of the page) is asked back, not taken as the answers
- Issue: Orchestrator notes: create_session needs the repository URL in its exact case or the kit's hooks do not load

## For the repo's notes
- serve.js must name no hook file: the guard blocks scripts whose text mentions hooks, so it keeps its own small readJson/writeJson.
- Tests that start the local server remove CLAUDE_CODE_REMOTE from the child environment; cloud sessions set it to true.

## For the knowledge map
- Measured: in a Claude Code cloud session the owner's browser cannot reach a server on the container's 127.0.0.1 (source: plan critic, this flow; STATE serve prints it and starts nothing). The local answers server helps only in sessions on the owner's machine.
- Open question: does a background command's exit start Claude's turn in every client (desktop, CLI, cloud)? To be answered by the first real interview served on the owner's machine; recorded in src/factory/weekly-check/depends-on.md.
- Open question answered: where answers of a local page live: in .flow/answers.json, written by the local server (owner, 17 Dec).

## Hooks
- See .flow/PACE.md (a fresh agent judges the blocks; not judged here).
