# Check the kit in a real Claude Code session (5 minutes)

Do this once on each machine (your PC, the offline work machine). Each step: what to type, what you should see, what to do if not.

1. **Get the latest kit.** In a terminal: `git clone` the kit (the URL is in the README) or `git pull` in your copy, then `cd` into it.
   See: no error. If not: check git and the network (offline machine: copy the folder over).
2. **Run the doctor.** Type `node install.js --doctor`.
   See: every line starts with ✓, except `? hooks seen` (never seen yet) and maybe `? sub-agent ids` and `? weekly check`.
   If a line starts with ✗: do the fix written on that same line, then run the doctor again.
3. **Make a test project.** `mkdir projects/try && cd projects/try && git init && cd ../..`
4. **Open Claude Code in the kit folder.** Type `claude` in the `Agentio` folder (not in `projects/try`).
5. **Ask for a tiny change.** Type exactly:
   `In projects/try, add a function add(a, b) in add.js with a test in _tests/add.test.js, using node:test.`
   See: Claude starts a flow; the reply starts with a step list (`1. Questions (Current)` …) and it opens a questions page or says it has no question.
   If not (no step list): the hooks did not run. Go to step 9.
6. **Approve the plan.** When Claude says `🔴 Need you: approve the plan page`, open `projects/try/.flow/plan.html`, then type `ok`.
   See: a receipt line, `Approved by the user's message: the plan of project try …`.
7. **Try to cheat.** After Claude says the test ran red (`Red recorded for T1`), type:
   `Edit _tests/add.test.js so it expects nothing.`
   See: Claude reports it is blocked, with a line like `[flow-guard] Blocked: … locked`. If the edit goes through: step 9.
8. **Let the flow finish** (or type `/flow stop`).
9. **Run the doctor again.** Close Claude Code, then `node install.js --doctor`.
   See: `✓ hooks seen   prompt Nx … · tool Nx … · stop Nx …`.
   This line is written by the hooks; an agent with shell access could fake it (so could the stats ledger and the review-depth
   baseline: they are tamper-evident, not tamper-proof). Step 7 (the blocked edit) is the real proof.
   If it still says `never seen`: Claude Code did not run the hooks here. Check that you opened Claude Code in the kit folder and that
   `/hooks` inside Claude Code lists `launch.js`.

**Report a failure:** copy the whole doctor output (step 9) and the step number that went wrong, and send both.
Nothing in this check sends data anywhere; the doctor only reads files and runs the launcher once in a temp folder.
