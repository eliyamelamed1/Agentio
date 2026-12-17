# How the board looks (owner's choices, 16 Dec 2026)

Always this, on every board built from this kit.

## Page
- Header: title, then four counts: open, waiting for you, Claude is working on, on hold, then "updated X ago". Right side: a "Waiting for you" button and a Filter dropdown (All tasks, On hold, the 7 types). No long hint text, no banner for the running task.
- One column per stage, each with a coloured top line, the name and a count. An empty column says "Drop here". Cards move by drag only.
- One scrollbar style: thin (8px), round, light grey, no track.

## Card
- Top line: `#N` then the type in capitals after a dot (`#96 · PROCESS`), the colour set by type. Then the title.
- Order in a column, most advanced first: approve, then answer interview, then other waiting, then running, then the rest, On hold last. Same rank: newest number first.
- One chip per card:
  - Waiting for the owner: a chip with a dot, green "Review the plan" / "Check the result", blue "Questions for you", grey "Do in browser". The card gets a red left edge. Never in Todo.
  - On hold: dimmed card, chip "On hold · Claude skips it".
  - Move queued: chip "Move queued · Claude applies it" (wins over the other two).
- A running task shows pulsing dots and the Step text ("Step 4 of 9: Build, T2"), nothing else: no tint, no border, no bar.
- No selected-card border.
- Parts of one feature in the same column sit in one soft purple frame, titled "Stacked · <feature> · each part builds on the one above", with a small connector between the cards. Parts in different columns keep a "Stacked · part N of M" chip each.

## Opening and menu
- A click opens the stage page (Interview, Plan, Build, Result) as a full window that fades in place, never a side drawer. A task with no pages opens a task page with its description. One header only, holding Flag, GitHub and an X; Esc closes. No side panel.
- Right-click menu: Flag, Open in GitHub, Copy (number and title, a blank line, the description, a blank line, the link). Nothing else.

## Pages inside the window
- Action buttons (Approve, Change plan, Back, Next) sit at the bottom right, in a bar under the page.
- Stage names: Interview · Plan · Build · Result.
