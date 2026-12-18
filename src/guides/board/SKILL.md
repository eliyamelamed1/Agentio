---
name: board
description: Use when making or moving a board task, or building the board page.
applies: any task
---

# The project board

GitHub issues and their labels are the only truth. The board page only shows them, and code makes both the page and the tasks (`node src/scripts/board.js`), so they always look the same. The look is in `look.md`; the page template is `docs/design/board/index.html` (change the look only by showing options first).

## Create a task

Run `node src/scripts/board.js task --title T --type Feature --why W --what X [--column Todo] [--feature slug --part 1/2]` (add `--dry` to look first). It sets the labels and the body and refuses what the rules below forbid. By hand, the same:

1. One issue. Title: what changes, for whom, in plain words. Body: `## Why` then `## What` (a real example, acceptance in Given / When / Then, what is out of scope). End with the attribution lines.
2. Two labels: one column (`Backlog` for an idea, `Todo` when ready to pick) and one `type: X`: Bug, Design, Docs, Feature, Process, Research, Setup.
3. A feature built in parts: title `<name> · part N of M`, and the label `feature: <slug>` on every part. The board shows them as one "Stacked" frame.
4. Never set `Approved (task)` before the owner approved the task, and never write the comment `approved` on an issue: that comment is the owner's own act and lets the task run alone (`BOARD.md` of the flow skill).

## Columns, left to right

Backlog → Todo → Task enrichment → Approved (task) → In progress → Approved (Result) → Staging → Production.

- Todo is Claude's. Claude takes it and moves it to Task enrichment (interview, then plan).
- A task with the label `On hold`, or flagged "On hold" on the page, is never taken, and the flow refuses to start on the label. Check the labels and the page's `flags` before taking any task. Only the owner takes the label off.
- Every other task is Claude's to work on.

## Waiting for the owner

A card waits for the owner only in Task enrichment, In progress (a build that stopped for the owner), Approved (Result) and Staging, and the chip says what for. Set `wait` in the card's data to one of: `answer interview`, `approve plan`, `approve look`, `approve result`, `browser handoff`. The page shows "Questions for you", "Review the plan", "Check the result", "Do in browser". Anything else is not waiting.

## What Claude keeps true

- `node src/scripts/board.js data --state f.json` prints the cards from GitHub (`f.json`: `{"wait": {"86": "approve plan"}, "run": {"104": {"name": "..."}}}`); write them to db doc `board/data` (use `ifVersion`). `build --out dir` writes the whole page. Do it whenever the owner writes, and after any label change.
- Pending moves (db collection `cards`, status `pending`): change the label on the issue, then set `done`.
- A running task: `run: {name}` (or `{step, of, name}` in a flow) on its card; remove it when it ends.
- Do not write the owner's name or personal details into any board file.
