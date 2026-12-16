# Board page (mockup, issue #104)

`index.html` is the board page (template: `__DATA__` is replaced by `{cols, items}`). Published as an artifact with the `db` capability.

- Data: `sync.sh` reads the GitHub issues and prints `{items, updatedAt}`; Claude writes it to the page's db doc `board/data`. Set `WAIT=86,88,...` for the tasks waiting for the owner.
- Moves: the owner drags a card (or "Move to"); the page writes db doc `cards/<n>` with `status: pending`. Claude applies the label on the GitHub issue and sets `status: done`. Only the owner approves into "Approved (task)": Claude never moves a card there.
- Scrollbars and tags follow `docs/design/pages/STANDARD.md` (round 10).

- Running tasks: a card with `run: {step, of, name}` in `board/data` shows "Step 4 of 9: Build, T2" with pulsing dots (owner's pick, 16 Dec). Claude writes `run` while a flow runs and removes it when it ends.
- A card opens the task's Interview / Plan / Result pages in a drawer (the real pages, loaded as the artifact's own files under `pages/`). Click outside, Esc or Close leaves.
