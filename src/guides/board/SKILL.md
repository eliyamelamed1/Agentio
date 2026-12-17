---
name: board
description: Use when creating or moving a task on the project board, or building the board page: columns, labels, who owns a card, the look.
applies: any task
---

# The project board

GitHub issues and their labels are the only truth. The board page only shows them. The exact look is in `look.md`; the page itself is `docs/design/board/index.html` (do not restyle it, change the look only by showing options first).

## Create a task

1. One issue. Title: what changes, for whom, in plain words. Body: `## Why` then `## What` (a real example, acceptance in Given / When / Then, what is out of scope). End with the attribution lines.
2. Two labels: one column (`Backlog` for an idea, `Todo` when ready to pick) and one `type: X`: Bug, Design, Docs, Feature, Process, Research, Setup.
3. A feature built in parts: title `<name> · part N of M`, and the label `feature: <slug>` on every part. The board shows them as one "Stacked" frame.
4. Never set `Approved (task)`: only the owner does. Never move a card into it.

## Columns, left to right

Backlog → Todo → Task enrichment → Approved (task) → In progress → Approved (Result) → Staging → Production.

- Todo is Claude's. Claude takes it and moves it to Task enrichment (interview, then plan).
- A task flagged "On hold" is never taken. Check the page's `flags` before taking any task.
- Every other task is Claude's to work on.

## Waiting for the owner

A card waits for the owner only in Task enrichment, Approved (Result) and Staging, and the chip says what for. Set `wait` in the card's data to one of: `answer interview`, `approve plan`, `approve result`, `browser handoff`. The page shows "Questions for you", "Review the plan", "Check the result", "Do in browser". Anything else is not waiting.

## What Claude keeps true

- `sync.sh` prints the cards from GitHub; write them to db doc `board/data` (use `ifVersion`). Do it whenever the owner writes, and after any label change.
- Pending moves (db collection `cards`, status `pending`): change the label on the issue, then set `done`.
- A running task: `run: {name}` (or `{step, of, name}` in a flow) on its card; remove it when it ends.
- Do not write the owner's name or personal details into any board file.
