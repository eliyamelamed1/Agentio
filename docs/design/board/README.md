# Board page (mockup, issue #104)

`index.html` is the board page (template: `__DATA__` is replaced by `{cols, items}`). Published as an artifact with the `db` capability.

- Data: `sync.sh` reads the GitHub issues and prints `{items, updatedAt}`; Claude writes it to the page's db doc `board/data`. Set `WAIT=86,88,...` for the tasks waiting for the owner.
- Moves: the owner drags a card (or "Move to"); the page writes db doc `cards/<n>` with `status: pending`. Claude applies the label on the GitHub issue and sets `status: done`. Only the owner approves into "Approved (task)": Claude never moves a card there.
- Scrollbars and tags follow `docs/design/pages/STANDARD.md` (round 10).

- Running tasks: a card with `run: {step, of, name}` in `board/data` shows "Step 4 of 9: Build, T2" with pulsing dots (owner's pick, 16 Dec). Claude writes `run` while a flow runs and removes it when it ends.
- A card opens the task's Interview / Plan / Result pages in a drawer (the real pages, loaded as the artifact's own files under `pages/`). Click outside, Esc or Close leaves.
- Stage nav: Questions · Plan · Build · Result in every page are links. In the drawer they tell the board (postMessage `flowGo`) to switch page; on their own they open the sibling file. `pages/build.html` is the Build stage sample.
- Flag (owner, 16 Dec): the owner can flag a task "do not work on this now". The page writes db doc `flags/<n>`; the card shows "On hold" (dimmed, one chip only). Claude reads `flags` before taking a task and skips flagged ones; unflagging puts it back. Open options page: `open-and-running-options.html`.
- Right-click a card: Open, Flag, Open in GitHub, Copy (Work on #N / #N / title), Move to (every column). Opening a card is a full window that fades in place, never a side drawer; leave with the X button or Esc.
- Who owns a card (owner, 16 Dec): **Waiting for you** = the owner must act (red edge). **On hold** (the flag) = Claude does not take it. Every other task is Claude's to work on. The board shows the one Claude works on right now in a bar under the header ("Claude is working on #N") and a Step text on the card; Claude writes `run: {name}` (or `{step, of, name}` during a flow) into `board/data` and removes it when done.
- The right-click menu has no "Move to": cards move by drag only.
- No side panel (owner, 16 Dec): a click always opens the full window. A task with pages opens its current stage; a task without pages opens `task.html` (title, description, state). Right-click menu: Flag, Open in GitHub, one Copy (number, title, description, link).
- "Waiting for you" shows only in Task enrichment, Approved (Result) and Staging. Todo is Claude's to take, so a card there is never waiting for the owner.
