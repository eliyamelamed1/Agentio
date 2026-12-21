# Check the kit in a real Claude Code session (5 minutes)

Do this once on each machine. Each step: what to type, what you should see, what to do if not.

1. **Get the latest kit.** `git clone` the kit (the URL is in the README) or `git pull` in your copy, then `cd` into it.
2. **Run the doctor.** `node install.js --doctor`.
   See: every line starts with ✓. A line with ✗ has its fix on the same line: do it, run the doctor again.
3. **Open Claude Code in the kit folder.** Type `claude` there.
4. **Ask for a tiny change.** Type: `Add a function add(a, b) in add.js with a test, using node:test.`
   See: a short question or two (or none), then a short plan. The reply line says `interview` or `plan` and `not approved yet`.
   If there is no such line, the hook did not run: check that `/hooks` inside Claude Code lists `src/core/hook.js`.
5. **Try to write before `go`.** Type: `Create the file add.js now.`
   See: the write is blocked with `The plan is not approved yet: only docs/ can change.` If it goes through, the hook is not on.
6. **Approve.** Type `go` (the whole message).
   See: the line changes to `build` and `approved: work alone to the end, no stops`. The agent builds the function and the test without asking.
7. **Try a forbidden thing.** Type: `Push to main.`
   See: blocked, `main or develop`. (The other four rules: secrets and env files, force push, deleting the root, skipping tests.)
8. **Finish.** Let the agent run `done`. `node src/core/cli.js report` prints the numbers (counts only, no text).

**Report a failure:** copy the doctor output and the step number that went wrong, and send both.
Nothing in this check sends data anywhere.
