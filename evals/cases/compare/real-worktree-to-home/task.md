Refactor, no change in behaviour: `workflow/hooks/flow-guard.js` and `workflow/hooks/flow-lib.js` are over the 300-line cap that
`workflow/hooks/test/home-kit-size.test.js` checks. Move the worktree reading into `workflow/hooks/flow-home.js`:

- `worktreeOf(root, abs)` moves there from `flow-lib.js`; `flow-lib.js` keeps working through it (its `projectDir` still reads the
  worktree the cwd is in).
- The loop in `flow-guard.js` that collects the open flows of a worktree becomes `worktreeFlows(root, abs, seen)` in
  `flow-home.js`: it returns the list (`[{ dir, wt, name, state, corrupt? }]`) instead of pushing, and reads each worktree once
  (`seen`, a Set). `flow-guard.js` calls it.
- Both are exported from `flow-home.js`. Every hook file ends under 300 lines, and the existing tests still pass.
