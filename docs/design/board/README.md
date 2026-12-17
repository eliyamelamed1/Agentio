# Board page

`index.html` is the board page template (`__DATA__` is replaced by `{cols, items, updatedAt}`). It is built by code: `node src/scripts/board.js build` (data from GitHub issues) and tasks are created by `node src/scripts/board.js task`. How the board must look and how tasks are made: `src/guides/board/` (`SKILL.md`, `look.md`).

Published as an artifact with the `db` capability: the page reads db doc `board/data`, collection `cards` (moves the owner dragged: Claude applies the label on the issue, then marks `done`) and `flags` ("On hold": Claude does not take the task). `task.html` is the page a card without stage pages opens; `pages/` holds the stage pages.
