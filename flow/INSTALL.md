# /flow: install

Needs: Node 18 or newer, Claude Code. No internet, no npm install.

## Install (Windows or Linux)

1. Clone the repo (or copy its `flow/` folder) to the machine.
2. In a terminal, inside `flow/`: `node install.js`
3. Restart Claude Code.

What it does: copies the hooks to `~/.claude/hooks/` (their state goes to `~/.claude/flow-state/`, one small file per repo), the skill (with the reused Matt Pocock skills) to `~/.claude/skills/flow/`, and adds 3 hooks to `~/.claude/settings.json`. Your other settings and hooks stay. The first original is saved once as `settings.json.before-flow`. Running it again updates in place and keeps `LESSONS.md`; any rule the retro wrote into the skill files is overwritten, so copy those lines (listed in each task's RETRO.md) into `flow/skills/flow/` first.

Prefer to edit settings by hand? `settings-hooks.json` holds the block; replace `C:/Users/YOU` with your home folder (e.g. `/home/you`), or run `node install.js --print` for the block with your real paths.

## Check that it works (2 minutes)

1. `node run-tests.js` inside the folder → all tests pass.
2. Open Claude Code in a small repo. Describe a task that needs planning. The reply should start with a step list.
3. Before approving the plan, ask it to edit a source file → the edit is blocked with a reason.

If step 2 shows no step list, the hook did not run: check that `node` is on the PATH of the shell Claude Code uses, and that `/hooks` in Claude Code lists the three flow hooks.

## Per repo

Nothing to set up when `package.json` has a `test` script (and `typecheck`, `lint` if you have them). To override, create `.flow/config.json` (you write it; the agent cannot):

```json
{ "test": "npm test", "typecheck": "npx --no-install tsc --noEmit", "lint": "npx --no-install eslint .", "testFile": "npx vitest run {files}", "timeoutSec": 240 }
```

`testFile` is optional: the command for running only one task's test files when recording red. Add `.flow/` to `.git/info/exclude` if you do not want it in git.

## Commands you type

| Type | What it does |
|---|---|
| (nothing) | Describe the task. The flow starts by itself when the task needs planning. |
| `/flow <task>` | Force the flow for this task. |
| `/flow ok` | Approve what waits: the plan, or the final explain page. A plain "ok", "yes", "אוקיי" or "כן" also works while something waits. The command must be the whole message. |
| `/flow off` · `/flow on` | Pause (all hooks go quiet) · resume. |
| `/flow type <name>` | Change the type: feature, bug, refactor, research. |
| `/flow unlock` | Unlock the current task's tests for one fix, when the test itself is wrong. |
| `/flow add <file>` | Let the current task touch one more file (a glob works). |
| `/flow stop` | Close the flow for good, so a new one can start. |

## Limits, honestly

- Not tested inside a real Claude Code session here. The tests call the hooks the way Claude Code does (JSON on stdin), per the hooks documentation as of December 2026. An older Claude Code may differ; step 2 above tells you.
- If your Claude Code runs `/flow ok` as a skill call and the hook does not see the text, type `flow ok` without the slash, or just `ok`.
- Approvals are stored outside the repo (`~/.claude/flow-state/`), and a plan is only approved if the page you saw matches it. Shell commands are checked by parsing the command line: `cd`, redirects, write commands (rm, mv, sed -i, git checkout -- …), nested shells (`bash -c`, `cmd /c`, `powershell -c`), xargs, find, and scripts that call file-write functions. A compiled program or a script file that writes files is not caught. Hooks stop the normal shortcuts; they are not a security wall.
- "Red" means the test command failed. It cannot tell a real red from a typo; the skill tells the agent to read the output.
- A test suite slower than 4 minutes per command hits the time limit and counts as red. Raise `timeoutSec`, and the Stop hook `timeout` in settings.json (now 900 seconds).
- "One screen" on the pages is enforced by text length limits, not by measuring pixels.

## Remove

`node install.js --remove` takes the hooks out of settings.json. Delete `~/.claude/hooks/flow-*.js` and `~/.claude/skills/flow/` to remove the files.

## What is inside

- `hooks/`: flow-turn (every message), flow-guard (before edits), flow-proof (before the agent stops), flow-state (phase changes), flow-lib (shared), tests.
- `skills/flow/`: SKILL.md, pages.md, review.md, retro.md, build-page.js, page-template.html, tests.
- `skills/flow-chat/`: the same flow for Claude app conversations. Zip that folder to add it as a skill in the Claude app.
- `vendor/mattpocock/`: skills reused as method references, MIT license, from github.com/mattpocock/skills.
