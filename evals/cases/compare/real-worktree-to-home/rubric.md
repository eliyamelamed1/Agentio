Score 0 to 10.

- 3: no behaviour change: the worktree tests and the guard's tests pass as before; the back-link check (the repository names the worktree) is kept.
- 2: `worktreeOf` and `worktreeFlows(root, abs, seen)` live in and are exported from `flow-home.js`; `worktreeFlows` returns its list and reads a worktree once.
- 2: `flow-lib.js` and `flow-guard.js` use them and no copy of the moved code is left behind; no require cycle breaks at load.
- 2: every hook file is under 300 lines, without hiding code (no logic squeezed into unreadable lines just to pass the cap).
- 1: comments that explained the moved code moved with it.
