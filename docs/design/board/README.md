# Board page (mockup, issue #104)

`index.html` is the board page (template: `__DATA__` is replaced by `{cols, items}`). Published as an artifact with the `db` capability.

- Data: `sync.sh` reads the GitHub issues and prints `{items, updatedAt}`; Claude writes it to the page's db doc `board/data`. Set `WAIT=86,88,...` for the tasks waiting for the owner.
- Moves: the owner drags a card (or "Move to"); the page writes db doc `cards/<n>` with `status: pending`. Claude applies the label on the GitHub issue and sets `status: done`. Only the owner approves into "Approved (task)": Claude never moves a card there.
- Scrollbars and tags follow `docs/design/pages/STANDARD.md` (round 10).
