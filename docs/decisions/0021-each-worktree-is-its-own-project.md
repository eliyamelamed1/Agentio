# 0021 Each worktree is its own project; its committed kit scripts run while another checkout's flow is open

- **Decision:** A git worktree of the home repository is its own project for the guard. The kit's own scripts there (`run-tests.js`, `install.js`, `evals/*.js`, `scripts/guide.js`, the workflow and guard sources) are trusted like the root's when that worktree has no open flow and the file is exactly as committed there (its text equals the blob at the worktree's HEAD; the index is not trusted) and the repository names that folder as its worktree (the back-link in `.git/worktrees/<name>/gitdir`). The open flow of the main checkout still locks its own files, its state and the kit there. `scripts/guide.js` and `scripts/guide-html.js` join the kit sources: trusted to run, locked while a flow is open.
- **Why:** The owner: the kit should work for parallel work, not be switched off. A second task in a worktree could not run its own tests, installer or guide build while the main checkout waited at a stop, because the guard judged every script by the main checkout alone; the only way out was `/flow off`, which pauses the other flow too.
- **Rejected:** Trusting any script in a worktree (an edited `run-tests.js` there could feed a hook a made-up prompt; the commit makes the change visible and reviewable); moving the flow state into each worktree (approvals must stay outside every repo, decision 0003); a `--sandbox` flag on the command (the script could reset it).
- **Date:** 2026-12-06

## Limits

The guard is a tripwire, not a sandbox (decision 0018). A committed script still runs the worktree's test files, as `STATE verify` runs a project's tests. A worktree that opens its own flow is read like any other folder until that flow closes.

Only the entry file is compared with the commit: a file it requires, an argument (`run-tests.js --only <file>`) or a copy over it earlier in the same command line is not, the same gaps the root checkout's trusted scripts already have. A commit is not proof anyone saw the change: a detached worktree can run a throwaway commit no branch keeps. What the rule does guarantee: the guard itself never runs the agent's code while checking (no lazy fetch, no replace refs, no fsmonitor), and an edit to the entry file that is not committed is read like any script.

## A worktree inside the main checkout (2026-12-15)

Claude Code puts its worktrees in `.claude/worktrees/<name>` and still names the main checkout as the project folder, so every hook read such a session as the main checkout's: the main flow's step list on each prompt, and every source edit in the worktree refused as "not in the task" of a flow it has nothing to do with. Now the project of a hook call is the worktree its cwd is in (`flow-lib.js` `projectDir`, with the same back-link check as above), wherever that worktree sits: its own flow state, its own `.flow/`. The guard alone still starts from the folder Claude Code opened (`topDir`), so the main checkout's flows guard the main checkout's own files from any cwd; a worktree's files are left out of those flows, of their seals and of the main tree's fingerprint, and the worktree's own open flow guards them instead.

Limit: the turn and stop hooks follow the cwd, so a session of the main flow that moves its cwd into a worktree is read there as the worktree's until it moves back. The guard does not follow it: the main checkout's files, state and kit stay locked.
