# /flow: install

Needs: Node 18 or newer, Claude Code. No internet, no npm install.

## Install (Windows or Linux)

1. Clone the repo to the machine.
2. In a terminal, at the repo root: `node install.js <path-to-your-repo>`
3. Restart Claude Code in that repo.

What it does: copies the hooks to `<repo>/.claude/hooks/`, the skill (with the reused Matt Pocock skills) to `<repo>/.claude/skills/flow/`, creates `<repo>/agentio.config.json` if missing, and adds 3 hooks to `<repo>/.claude/settings.json`. The repo's other settings and hooks stay. The first original is saved once as `settings.json.before-agentio`. A broken `settings.json` stops the install before anything is copied. Approval state stays outside the repo (`~/.claude/flow-state/`, one small file per repo).

It also installs the guides from `guides/` as skills in `<repo>/.claude/skills/<guide>/`, with the project's `agentio.config.json` values filled in (a home keeps the `{{config.…}}` tokens and adds one header line). Details: `guides/README.md`.

Running it again updates in place and keeps `agentio.config.json` and `LESSONS.md`. Rules the retro wrote into other skill files are overwritten: copy those lines (listed in each task's RETRO.md) into `workflow/skills/flow/` first.

If you had the old install in `~/.claude`, its 3 hooks are removed from `~/.claude/settings.json` (nothing else), so nothing fires twice. Old files there stay; delete them if you like.

Cloud sessions ignore hooks in a repo's `settings.json`. Use `node install.js --cloud <repo>`: it copies the same files, adds no hooks to the repo, and writes `.claude/agentio-cloud-setup.sh`. Put `sh .claude/agentio-cloud-setup.sh` in the cloud environment's setup script; it adds the 3 hooks to the user settings, pointing at the repo copy.

## Home repo (projects inside the kit)

`node install.js --home [dir]` (default: the kit's own folder) does the repo install in `<dir>`, adds `"home": true` to `<dir>/agentio.config.json`, creates `projects/.gitkeep` and adds `projects/*` and `!projects/.gitkeep` to `<dir>/.gitignore` (lines already there stay). A broken `settings.json` or `agentio.config.json` stops it before anything is written. Open Claude Code in `<dir>`; clone each project to `projects/<name>/`. Add `--cloud` for cloud sessions (the setup script goes to `<dir>/.claude/`). `node install.js --home --check [dir]` exits 1 and lists what is wrong, each line with its fix: a file of `.claude/` that differs from `workflow/` (`LESSONS.md` is skipped: it is edited in place), a hook missing from `.claude/settings.json` (a `--cloud` home has its setup script instead), or no `"home": true`. `--home` repairs all of it, our matcher and timeouts included; a `disableAllHooks` you set is left alone and named, for you to delete by hand. `node install.js --check <repo>` does the same check for a repo install. Both print one line with the always-loaded total (every skill and agent name + description, plus the flow hook's no-flow line) against `contextBudget.alwaysLoadedTotalChars`: over it is a warning, never a failure.

Each project, and the home itself, has its own flow state, `.flow/` and commands (`agentio.config.json` or `.flow/config.json` in that project). The guard checks every file a tool call touches against the flow of the project it belongs to, after following symlinks. While any project has a flow open, the kit stays locked from everywhere in the home: the home's `.claude/` (as a folder too: `rm -rf .claude`, `git restore .`), its `agentio.config.json`, the sources `workflow/`, `install.js` and `run-tests.js`, `~/.claude/flow-state/`, and every run of `install.js` except `--check`, `--print`, `--help` and `--chat`. The skill's text (`.claude/skills/flow/*.md` and `workflow/skills/flow/*.md`) stays editable for the retro.

Choosing the project: the folder the shell is in decides; from the home folder, `flow-state.js use <name>` (or `use home`) picks one and `flow-state.js projects` lists them. `--project <name>` works on any `flow-state.js` command. `home` and `.` always mean the home: a folder `projects/home` is not a project (its files count as the home's; the commands say so). Approving: with one thing waiting, `ok` approves it (or answers it, when it is a question); with several, a bare `ok` approves none and the agent lists them: reply `ok <name>` (`OK A`, `ok, a`, `lgtm a`, `approve a` work too).

Claude app chats have no hooks. `node install.js --chat <out-dir>` builds `flow-chat.skill` (add it as a skill) and `PROJECT-RULES.template.md` (fill in per project).

Prefer to edit settings by hand? `node install.js --print` prints the block.

## Check that it works (2 minutes)

1. `node run-tests.js` at the repo root → all tests pass.
2. Open Claude Code in a small repo. Describe a task that needs planning. The reply should start with a step list.
3. Before approving the plan, ask it to edit a source file → the edit is blocked with a reason.

If step 2 shows no step list, the hook did not run: check that `node` is on the PATH of the shell Claude Code uses, and that `/hooks` in Claude Code lists the three flow hooks.

## Per repo

Nothing to set up when `package.json` has a `test` script (and `typecheck`, `lint` if you have them). Otherwise put the commands in `agentio.config.json` under `commands`. To override them just for you, create `.flow/config.json` (you write it; the agent cannot; it wins over `agentio.config.json`):

```json
{ "test": "npm test", "typecheck": "npx --no-install tsc --noEmit", "lint": "npx --no-install eslint .", "testFile": "npx vitest run {files}", "timeoutSec": 240 }
```

`testFile` is optional: the command for running only one task's test files when recording red. Add `.flow/` to `.git/info/exclude` if you do not want it in git.

## Commands you type

| Type | What it does |
|---|---|
| (nothing) | Describe the task. The flow starts by itself when the task needs planning. |
| `/flow <task>` | Force the flow for this task. |
| `/flow ok` | Approve what waits: the plan, or the final explain page. A plain "ok", "yes", "אוקיי" or "כן" also works while something waits. The command must be the whole message. In a home with several projects waiting: `ok <name>`. |
| `/flow off` · `/flow on` | Pause (all hooks go quiet) · resume. |
| `/flow type <name>` | Change the type: feature, bug, refactor, research. |
| `/flow unlock` | Unlock the current task's tests for one fix, when the test itself is wrong. |
| `/flow add <file>` | Let the current task touch one more file (a glob works). |
| `/flow stop` | Close the flow for good, so a new one can start. |
| `/flow reset [name]` | Clear a project's flow state (use it when the state file is damaged; the message names the file). |
| `kit ok` | Accept a change to the kit (hooks or settings) made during a flow. Until then nothing is approved or proven. |
| `seal ok` · `seal ok <name>` | Accept files as they are now after `SEAL BROKEN` (a locked test, a file before plan approval, or the plan changed). Say it only if the change is yours. |

## Limits, honestly

- Not tested inside a real Claude Code session here. The tests call the hooks the way Claude Code does (JSON on stdin), per the hooks documentation as of December 2026. An older Claude Code may differ; step 2 above tells you.
- If your Claude Code runs `/flow ok` as a skill call and the hook does not see the text, type `flow ok` without the slash, or just `ok`.
- Approvals are stored outside the repo (`~/.claude/flow-state/`), and a plan is only approved if the page you saw matches it. Shell commands are checked by parsing the command line: `cd`/`pushd` and folder flags (`git -C`, `make -C`, `tar -C`, `pnpm -C`/`--dir`, `npm --prefix`, `yarn --cwd`, `env -C`), redirects, write commands (rm, mv, cp, sed -i, dd, rsync, tar, unzip, curl -o, git checkout -- …), nested shells (`bash -c`, `cmd /c`, `powershell -c`), xargs, find, symlinks. When the guard cannot read where a command writes (a variable set outside the command, `$(…)`, an inline script that writes files such as `node -e`/`python -c`/`perl -e`, `patch`/`git apply`/`git am` (the diff picks the files), `source`, a wrapper it cannot parse, a command over 20,000 characters), it blocks while any flow is open. If the guard itself fails, it blocks. `NAME=value` set earlier in the same command is read. `$HOME`, `~`, `%USERPROFILE%` and a set `$TMPDIR` are read, unless the command sets them itself. A compiled program or a script file (`node build.js`) that writes files is not caught. Hooks stop the normal shortcuts; they are not a security wall.
- Caught by neither the guard nor the seals: a change to a project file in the build phase that is in no task and not a locked test (git, a formatter, a script can make it; review and the diff are the net); a script file or a compiled program that writes kit or state files; inline code that loads a hook through a variable path; a renamed copy of a hook that was also edited; an edit that keeps a sealed file's size and mtime (the seal hashes only files whose size or mtime moved); anything after `/flow off`, or when Claude Code does not run the hooks (`disableAllHooks`, a narrowed matcher: `--home --check` reports both).
- Also not caught: a script file that calls a hook (only a command that has the hook's path in it is blocked); nested repos and submodules (the tree seal does not see inside them); an edit that keeps size and mtime; in the build phase, a non-task, non-test file changed by git or a formatter. Dependency lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml` ...) are left out of the tree seal because a plain install writes them. Text is sealed with `\r\n` read as `\n`.
- "Red" means the test command failed. It cannot tell a real red from a typo; the skill tells the agent to read the output.
- A test suite slower than 4 minutes per command hits the time limit and counts as red. Raise `timeoutSec`, and the Stop hook `timeout` in settings.json (now 900 seconds).
- "One screen" on the pages is enforced by text length limits, not by measuring pixels.

## Remove

`node install.js --remove <repo>` takes the hooks out of the repo's settings.json. Delete `<repo>/.claude/hooks/flow-*.js`, `agentio-user-hooks.js` and `<repo>/.claude/skills/flow/` to remove the files.

## What is inside

- `hooks/`: flow-turn (every message), flow-guard (before edits), flow-proof (before the agent stops), flow-state (phase changes), flow-lib (shared), flow-shell, flow-cmds and flow-walk (what a shell command writes), flow-home (projects in a home), flow-kit (the kit fingerprint), flow-seal (the seals: locked tests, the tree before approval, the plan), tests.
- `skills/flow/`: SKILL.md, pages.md, review.md, retro.md, build-page.js and plan-page.js (the page builders), page-template.html and plan-template.html (their looks), tests.
- `skills/flow-chat/`: the same flow for Claude app conversations. `node install.js --chat <dir>` zips it into a skill with the project rules template.
- `hooks/agentio-user-hooks.js`: the safe settings merge, also used by the cloud setup script.
- `vendor/mattpocock/`: skills reused as method references, MIT license, from github.com/mattpocock/skills.
