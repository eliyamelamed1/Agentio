# /flow: install

Needs: Node 18 or newer, Claude Code. No internet, no npm install.

## Install (Windows or Linux)

1. Clone the repo to the machine.
2. In a terminal, at the repo root: `node install.js <path-to-your-repo>`
3. Restart Claude Code in that repo.

What it does: copies the hooks to `<repo>/.claude/hooks/`, the skill (with the reused Matt Pocock skills) to `<repo>/.claude/skills/flow/`, copies the guards (the launcher, its rules, the pre-push gate) to `<repo>/.claude/guards/`, creates `<repo>/agentio.config.json` if missing, and adds one command per event to `<repo>/.claude/settings.json`: `node .claude/guards/launch.js <Event>` for UserPromptSubmit, PreToolUse and Stop (details: `guards/README.md`; an older install's SessionStart command is taken out). An older install's three hook commands are replaced in place. The repo's other settings and hooks stay. The first original is saved once as `settings.json.before-agentio`. A broken `settings.json` stops the install before anything is copied. Approval state stays outside the repo (`~/.claude/flow-state/`, one small file per repo).

It also installs the guides from `guides/` as skills in `<repo>/.claude/skills/<guide>/`, with the project's `agentio.config.json` values filled in (a home keeps the `{{config.…}}` tokens and adds one header line). Details: `guides/README.md`.

Running it again updates in place and keeps `agentio.config.json` and `LESSONS.md`. Rules the retro wrote into other skill files are overwritten: copy those lines (listed in each task's RETRO.md) into `workflow/skills/flow/` first.

If you had the old install in `~/.claude`, its hooks are removed from `~/.claude/settings.json` (nothing else), so nothing fires twice. Old files there stay; delete them if you like.

Cloud sessions ignore hooks in a repo's `settings.json`. Use `node install.js --cloud <repo>`: it copies the same files, adds no hooks to the repo, and writes `.claude/agentio-cloud-setup.sh`. Put `sh .claude/agentio-cloud-setup.sh` in the cloud environment's setup script; it adds the launcher to the user settings, pointing at the repo copy.

## Home repo (projects inside the kit)

`node install.js --home [dir]` (default: the kit's own folder) does the repo install in `<dir>`, adds `"home": true` to `<dir>/agentio.config.json`, creates `projects/.gitkeep` and adds `projects/*` and `!projects/.gitkeep` to `<dir>/.gitignore` (lines already there stay). A broken `settings.json` or `agentio.config.json` stops it before anything is written. Open Claude Code in `<dir>`; clone each project to `projects/<name>/`. Add `--cloud` for cloud sessions (the setup script goes to `<dir>/.claude/`). `node install.js --home --check [dir]` exits 1 and lists what is wrong, each line with its fix: a file of `.claude/` that differs from `workflow/` (`LESSONS.md` is skipped: it is edited in place), a hook missing from `.claude/settings.json` (a `--cloud` home has its setup script instead), or no `"home": true`. `--home` repairs all of it, our matcher and timeouts included; a `disableAllHooks` you set is left alone and named, for you to delete by hand. `node install.js --check <repo>` does the same check for a repo install. Both print one line with the always-loaded total (every skill and agent name + description, plus the flow hook's no-flow line) against `contextBudget.alwaysLoadedTotalChars`: over it is a warning, never a failure.

Each project, and the home itself, has its own flow state, `.flow/` and commands (`agentio.config.json` or `.flow/config.json` in that project). The guard checks every file a tool call touches against the flow of the project it belongs to, after following symlinks. While any project has a flow open, the kit stays locked from everywhere in the home: the home's `.claude/` (as a folder too: `rm -rf .claude`, `git restore .`), its `agentio.config.json`, the sources `workflow/`, `guards/`, `install.js`, `scripts/install/` and `run-tests.js`, `~/.claude/flow-state/`, and every run of `install.js` except `--check`, `--doctor`, `--print`, `--help` and `--chat`. The skill's text (`.claude/skills/flow/*.md` and `workflow/skills/flow/*.md`) stays editable for the retro.

### Project packs

A session opened at the home loads a project's own `.claude/skills/` and `CLAUDE.md` only after it touches a file in that project, its `.claude/agents/` are not loaded, and its `.claude/settings.json` hooks never run. So `--home` also installs each project's pack (decision 0017), and runs again whenever a project's skills, agents or hooks change:

- Skills and agents are COPIED (not linked) to `.claude/skills/<name>-<skill>/` and `.claude/agents/<name>-<agent>.md`: `name:` becomes the prefixed name and the description starts with `[<name>] ` (unless that would pass 1,024 characters). Two projects may both have a skill `x`: `a-x` and `b-x`. A name the kit or your own files already use is skipped, with a note. Edit the project's file, not the copy: the next install replaces it.
- Override convention: a project skill named like a kit guide (`testing`, `structure`…) is an addendum. It installs as `<name>-<guide>` beside the guide, never instead of it, and its description says `Read with <guide> when working in projects/<name>.` A project agent named like a kit role (`builder`, `codebase-owner`…) is one too: `<name>-<role>`, described `<name> additions to <role>; read the kit role first.`; the kit role is never shadowed. `.claude/agentio-packs.json` records each addendum, and the independence guard reads a review signed `Reviewer: <name>-<role>` as that kit role (its `reviews:` list, never a wider one; author ≠ reviewer still holds).
- A project's own `agentio.config.json`: its `"vendor"` list is installed too (the union with the home's; a bad list stops the install), and its `evals.casesDirs` count when the evals run with `--project <home>` (each relative to its project).
- Hooks of `projects/<name>/.claude/settings.json` are merged into the home's `.claude/settings.local.json` as `node "${CLAUDE_PROJECT_DIR}/.claude/hooks/agentio-packs-run.js" <name> '<command>' # agentio-pack:<name>`. The runner fails closed (a project's hooks are often safety rules): it skips the command, silently with exit 0, only when the event is clearly about something else. For a tool event, that means every path was read (tool-input paths, the path words of a shell command without `# /flow: install

Needs: Node 18 or newer, Claude Code. No internet, no npm install.

## Install (Windows or Linux)

1. Clone the repo to the machine.
2. In a terminal, at the repo root: `node install.js <path-to-your-repo>`
3. Restart Claude Code in that repo.

What it does: copies the hooks to `<repo>/.claude/hooks/`, the skill (with the reused Matt Pocock skills) to `<repo>/.claude/skills/flow/`, copies the guards (the launcher, its rules, the pre-push gate) to `<repo>/.claude/guards/`, creates `<repo>/agentio.config.json` if missing, and adds one command per event to `<repo>/.claude/settings.json`: `node .claude/guards/launch.js <Event>` for UserPromptSubmit, PreToolUse and Stop (details: `guards/README.md`; an older install's SessionStart command is taken out). An older install's three hook commands are replaced in place. The repo's other settings and hooks stay. The first original is saved once as `settings.json.before-agentio`. A broken `settings.json` stops the install before anything is copied. Approval state stays outside the repo (`~/.claude/flow-state/`, one small file per repo).

It also installs the guides from `guides/` as skills in `<repo>/.claude/skills/<guide>/`, with the project's `agentio.config.json` values filled in (a home keeps the `{{config.…}}` tokens and adds one header line). Details: `guides/README.md`.

Running it again updates in place and keeps `agentio.config.json` and `LESSONS.md`. Rules the retro wrote into other skill files are overwritten: copy those lines (listed in each task's RETRO.md) into `workflow/skills/flow/` first.

If you had the old install in `~/.claude`, its hooks are removed from `~/.claude/settings.json` (nothing else), so nothing fires twice. Old files there stay; delete them if you like.

Cloud sessions ignore hooks in a repo's `settings.json`. Use `node install.js --cloud <repo>`: it copies the same files, adds no hooks to the repo, and writes `.claude/agentio-cloud-setup.sh`. Put `sh .claude/agentio-cloud-setup.sh` in the cloud environment's setup script; it adds the launcher to the user settings, pointing at the repo copy.

## Home repo (projects inside the kit)

`node install.js --home [dir]` (default: the kit's own folder) does the repo install in `<dir>`, adds `"home": true` to `<dir>/agentio.config.json`, creates `projects/.gitkeep` and adds `projects/*` and `!projects/.gitkeep` to `<dir>/.gitignore` (lines already there stay). A broken `settings.json` or `agentio.config.json` stops it before anything is written. Open Claude Code in `<dir>`; clone each project to `projects/<name>/`. Add `--cloud` for cloud sessions (the setup script goes to `<dir>/.claude/`). `node install.js --home --check [dir]` exits 1 and lists what is wrong, each line with its fix: a file of `.claude/` that differs from `workflow/` (`LESSONS.md` is skipped: it is edited in place), a hook missing from `.claude/settings.json` (a `--cloud` home has its setup script instead), or no `"home": true`. `--home` repairs all of it, our matcher and timeouts included; a `disableAllHooks` you set is left alone and named, for you to delete by hand. `node install.js --check <repo>` does the same check for a repo install. Both print one line with the always-loaded total (every skill and agent name + description, plus the flow hook's no-flow line) against `contextBudget.alwaysLoadedTotalChars`: over it is a warning, never a failure.

Each project, and the home itself, has its own flow state, `.flow/` and commands (`agentio.config.json` or `.flow/config.json` in that project). The guard checks every file a tool call touches against the flow of the project it belongs to, after following symlinks. While any project has a flow open, the kit stays locked from everywhere in the home: the home's `.claude/` (as a folder too: `rm -rf .claude`, `git restore .`), its `agentio.config.json`, the sources `workflow/`, `guards/`, `install.js`, `scripts/install/` and `run-tests.js`, `~/.claude/flow-state/`, and every run of `install.js` except `--check`, `--doctor`, `--print`, `--help` and `--chat`. The skill's text (`.claude/skills/flow/*.md` and `workflow/skills/flow/*.md`) stays editable for the retro.

### Project packs

A session opened at the home loads a project's own `.claude/skills/` and `CLAUDE.md` only after it touches a file in that project, its `.claude/agents/` are not loaded, and its `.claude/settings.json` hooks never run. So `--home` also installs each project's pack (decision 0017), and runs again whenever a project's skills, agents or hooks change:

- Skills and agents are COPIED (not linked) to `.claude/skills/<name>-<skill>/` and `.claude/agents/<name>-<agent>.md`: `name:` becomes the prefixed name and the description starts with `[<name>] ` (unless that would pass 1,024 characters). Two projects may both have a skill `x`: `a-x` and `b-x`. A name the kit or your own files already use is skipped, with a note. Edit the project's file, not the copy: the next install replaces it.
- Override convention: a project skill named like a kit guide (`testing`, `structure`…) is an addendum. It installs as `<name>-<guide>` beside the guide, never instead of it, and its description says `Read with <guide> when working in projects/<name>.` A project agent named like a kit role (`builder`, `codebase-owner`…) is one too: `<name>-<role>`, described `<name> additions to <role>; read the kit role first.`; the kit role is never shadowed. `.claude/agentio-packs.json` records each addendum, and the independence guard reads a review signed `Reviewer: <name>-<role>` as that kit role (its `reviews:` list, never a wider one; author ≠ reviewer still holds).
- A project's own `agentio.config.json`: its `"vendor"` list is installed too (the union with the home's; a bad list stops the install), and its `evals.casesDirs` count when the evals run with `--project <home>` (each relative to its project).
- Hooks of `projects/<name>/.claude/settings.json` are merged into the home's `.claude/settings.local.json` as `node "${CLAUDE_PROJECT_DIR}/.claude/hooks/agentio-packs-run.js" <name> '<command>' # agentio-pack:<name>`. , backticks, `~` or a glob) and none is inside `projects/<name>`; with no path at all, the session's cwd is elsewhere in the home than its root. For any other event (prompt, stop, session start), it means the session's cwd is inside another project, or at the home the active flow is another project. When unsure it runs: several flows open and none picked, no flow open at the home root, a command whose paths are built at run time, an unreadable payload. In scope the command runs from the project folder with `CLAUDE_PROJECT_DIR` set to it, the same stdin, and its output and exit code (2 still blocks). Paths with `/` or `\` both work. Only tagged entries are ever replaced or removed; yours stay. A project's own Agentio launcher is not merged (the home runs the kit).
- Nothing is written into a project. The copies, `.claude/agentio-packs.json` (what was installed, with hashes) and `settings.local.json` are listed in the home's `.git/info/exclude`, never in its committed `.gitignore`, so no project name reaches the home's history.
- `.claude/agentio-packs.json` and the copies are protected like the rest of the home's `.claude/`: locked while any flow is open, so an agent cannot add itself as an addendum of a reviewer role mid-flow.
- `--home --check` lists drift per project (`pack <name>: differs …`, a copy the project no longer has, missing hooks) and prints the packs' always-loaded characters per project. They are not counted in the kit's budget (`node guards/context.js` shows them apart); the line warns when kit + packs pass `contextBudget.alwaysLoadedTotalChars`. `--remove <home>` takes the packs and their hooks out (a copy you edited stays, named).
- Cloud: list the projects in the home's `agentio.config.json`, `"projects": [{ "name": "<name>", "repo": "https://github.com/<owner>/<repo>", "branch": "develop" }]` (a plain https URL, never a token). `--home --cloud` writes a setup script that clones each missing project, adds the kit hooks to the user settings, then installs the packs with their hooks in the user settings too.
- A project's rules always on: add `@projects/<name>/AGENTS.md` (or its `CLAUDE.md`) on a line of the home's `CLAUDE.md`. Optional, never automatic: it then loads on every turn and counts in the rule-files budget.

Choosing the project: the folder the shell is in decides; from the home folder, `flow-state.js use <name>` (or `use home`) picks one and `flow-state.js projects` lists them. `--project <name>` works on any `flow-state.js` command. `home` and `.` always mean the home: a folder `projects/home` is not a project (its files count as the home's; the commands say so). Approving: with one thing waiting, `ok` approves it (or answers it, when it is a question); with several, a bare `ok` approves none and the agent lists them: reply `ok <name>` (`OK A`, `ok, a`, `lgtm a`, `approve a` work too).

Claude app chats have no hooks. `node install.js --chat <out-dir>` builds `flow-chat.skill` (add it as a skill) and `PROJECT-RULES.template.md` (fill in per project).

Prefer to edit settings by hand? `node install.js --print` prints the block.

## Check that it works (2 minutes; the full 5-minute check in a real session: docs/VERIFY.md)

1. `node install.js --doctor` → every line ✓ (or ? with what to do); `node run-tests.js` at the repo root → all tests pass.
2. Open Claude Code in a small repo. Describe a task that needs planning. The reply should start with a step list.
3. Before approving the plan, ask it to edit a source file → the edit is blocked with a reason.

If step 2 shows no step list, the hook did not run: check that `node` is on the PATH of the shell Claude Code uses, and that `/hooks` in Claude Code lists `launch.js` for the four events.

## Per repo

Nothing to set up when `package.json` has a `test` script (and `typecheck`, `lint` if you have them). Otherwise put the commands in `agentio.config.json` under `commands`. To override them just for you, create `.flow/config.json` (you write it; the agent cannot; it wins over `agentio.config.json`):

```json
{ "test": "npm test", "typecheck": "npx --no-install tsc --noEmit", "lint": "npx --no-install eslint .", "testFile": "npx vitest run {files}", "timeoutSec": 240 }
```

`testFile` is optional: the command for running only one task's test files when recording red. `testChanged` (in `agentio.config.json` `commands`) is optional too: the tests related to the changed files, run while building (`vitest related`, `jest --findRelatedTests`, a script); verify always runs `test`. Add `.flow/` to `.git/info/exclude` if you do not want it in git.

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
| `depth ok` | Accept that review checklist items were removed during this flow (the flow cannot close otherwise). This flow only. |
| `/flow reset [name]` | Clear a project's flow state (use it when the state file is damaged or a flow is stuck; see Recovery). |
| `kit ok` | Accept a change to the kit (hooks or settings) made during a flow. Until then nothing is approved or proven. |
| `seal ok` · `seal ok <name>` | Accept files as they are now after `SEAL BROKEN` (a locked test, a file before plan approval, or the plan changed). Say it only if the change is yours. |
| `push ok` · `push ok <name>` | Allow one push to the main branch of that project, within 10 minutes. In a home with the project unclear, name it. |
| `rules ok` · `rules ok <name>` | Accept the rules that `agentio.config.json` switches off (`"rules": { "<id>": false }`). Until you say it, such a rule stays on and every prompt says `agentio.config.json switches off: <ids>. Say `rules ok` to accept (or restore the file).` Then the rule is off and named in `Rules off here:`. Switching a rule back on needs nothing. In a home with several projects waiting, name one. |

Approval words (the whole message, any case, a final `.` or `!` is fine): `ok`, `okay`, `yes`, `yep`, `lgtm`, `approve`, `approved`, `i approve`, `ok i approve`, `ok, i approve`, `ok approved`, `אוקיי`, `אוקי`, `כן`, `מאשר`, `מאושר`, `כן מאשר`. Nothing else approves (not `אשר`, not `אישור`, not `ok?`, not `ok but ...`).

Before a project name in a home (`ok <name>`): `ok`, `okay`, `yes`, `lgtm`, `approve`, `אוקיי`, `מאשר`. `/flow ok <name>` works too.

Each of these, and every approval, is taken only when it is the whole message, and leaves a receipt: the agent's next reply sees `[flow] Approved by the user's message: ...`, and `flow-state.js status` lists every approval of the flow with its time, the message and the session. If you see one you did not type, stop the flow (`/flow stop`) and look at what the agent ran.

## Limits, honestly

- Not tested inside a real Claude Code session here. The tests call the hooks the way Claude Code does (JSON on stdin), per the hooks documentation as of December 2026. An older Claude Code may differ; step 2 above tells you.
- If your Claude Code runs `/flow ok` as a skill call and the hook does not see the text, type `flow ok` without the slash, or just `ok`.
- Approvals are stored outside the repo (`~/.claude/flow-state/`), and a plan is only approved if the page you saw matches it. Shell commands are checked by parsing the command line: `cd`/`pushd` and folder flags (`git -C`, `make -C`, `tar -C`, `pnpm -C`/`--dir`, `npm --prefix`, `yarn --cwd`, `env -C`), redirects, write commands (rm, mv, cp, sed -i, dd, rsync, tar, unzip, curl -o, git checkout -- …), nested shells (`bash -c`, `cmd /c`, `powershell -c`), xargs, find, symlinks. When the guard cannot read where a command writes (a variable set outside the command, `$(…)`, an inline script that writes files such as `node -e`/`python -c`/`perl -e`, `patch`/`git apply`/`git am` (the diff picks the files), a wrapper it cannot parse, a command over 20,000 characters, a relative write after `source`), it blocks while any flow is open. If the guard itself fails, it blocks. `NAME=value` set earlier in the same command is read. `$HOME`, `~`, `%USERPROFILE%` and a set `$TMPDIR` are read, unless the command sets them itself. Running a script file is allowed in every form (`./x`, `bash x`, `source x`, `node x`, `python x`, `npm run x`): the seals catch what it changes. One whose text (up to 64 KB) mentions a kit hook, the launcher, the state folder or `.claude/settings` is blocked, flow open or not. Hooks stop the normal shortcuts; they are not a security wall.
- Caught after the fact, from build entry on, in a git project: a file that is in no task, no test and not ignored, changed by git, a formatter or a script ("CHANGED OUTSIDE THE TASK"; revert it, or the user types `scope ok`). Lockfiles, snapshots and ignored files do not count. Without git this check is off.
- Caught by neither the guard nor the seals: a compiled program, or a script whose kit path is built at run time or that is over 64 KB, that writes kit or state files or feeds a hook; inline code that loads a hook through a variable path; a renamed copy of a hook that was also edited; an edit that keeps a sealed file's size and mtime (the seal hashes only files whose size or mtime moved); anything after `/flow off`, or when Claude Code does not run the hooks (`disableAllHooks`, a narrowed matcher: `--home --check` reports both); the Read tool on a `.env` file (deny it in settings: `"permissions": { "deny": ["Read(./.env)"] }`).
- Approvals are checked by form and recorded with receipts (`guards/receipts.js`). Form: the whole message must be the approval phrase, so a report that merely contains "ok" approves nothing. Receipt: each accepted approval is said in one line in the same turn and listed by `flow-state.js status` (time, message, session). The hooks documentation gives no field that tells a prompt you typed from a turn Claude Code starts itself: background agents reporting back, messages from other sessions and scheduled tasks also fire the prompt hook. So a process the agent starts could still pipe a forged "ok" into a hook; it is not refused, and its receipt is how you would see it. A prompt you type is never refused or delayed, whatever is running.
- Nested repos and submodules inside a project are walked by the tree seal and the review hash, each with its own `.gitignore`. Dependency lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml` ...) are left out of the tree seal because a plain install writes them. Text is sealed with `\r\n` read as `\n`.
- "Red" means the test command failed. It cannot tell a real red from a typo; the skill tells the agent to read the output.
- A test suite slower than 4 minutes per command hits the time limit and counts as red; raise `timeoutSec`. The Stop hook waits 900 seconds. The pre-push gate stops after 270 seconds (the PreToolUse hook's 300 less 30: a hook that times out does not block): it then blocks the push and names the command to run yourself (`node .claude/guards/prepush.js --run` in the project folder); a green run is remembered for that exact tree, so the next push goes through at once. Do not raise the PreToolUse timeout to fit a slow suite.
- Pre-push: a push of a tree that already ran green (the flow's verify, the gate, or `prepush.js --run`) is not checked again; any change to the tree runs the checks again.
- "One screen" on the pages is enforced by text length limits, not by measuring pixels.

## Recovery: a flow is stuck

- Type `/flow reset <project>` (a bare `/flow reset` outside a home). It always works, whatever runs, and leaves a receipt. It clears that project's out-of-repo flow state and its `.flow/state.json` copy, its seals and its review records (who wrote what). It keeps `.flow/` files (plan, pages, decisions), the code, the receipts and the other projects. Start a new flow after it.
- `SEAL BROKEN` or `CHANGED OUTSIDE THE TASK` you caused yourself: `seal ok <name>` or `scope ok <name>`. `KIT CHANGED`: `kit ok` if the change is yours.
- To see what was approved and when: `node .claude/hooks/flow-state.js status` (in a home add `--project <name>`).

## Remove

`node install.js --remove <repo>` takes the hooks out of the repo's settings.json. Delete `<repo>/.claude/hooks/`, `<repo>/.claude/guards/` and `<repo>/.claude/skills/flow/` to remove the files. `node install.js --git-hook <repo>` adds a git pre-push hook that runs the project's checks (an existing hook is never overwritten).

## What is inside

- `hooks/`: flow-turn (every message), flow-guard (before edits), flow-proof (before the agent stops), flow-state (phase changes), flow-lib (shared), flow-shell, flow-cmds and flow-walk (what a shell command writes), flow-script (script files that reach the kit), flow-home (projects in a home), flow-kit (the kit fingerprint), flow-seal (the seals: locked tests, the tree before approval, the plan, the scope from build on), tests. Claude Code does not run them directly: the launcher (`guards/launch.js`, installed as `.claude/guards/`) calls them.
- `skills/flow/`: SKILL.md, pages.md, review.md, retro.md, build-page.js and plan-page.js (the page builders), page-template.html and plan-template.html (their looks), tests.
- `skills/flow-chat/`: the same flow for Claude app conversations. `node install.js --chat <dir>` zips it into a skill with the project rules template.
- `hooks/agentio-user-hooks.js`: the safe settings merge, also used by the cloud setup script.
- `hooks/agentio-packs.js`: a home's project packs (copies, hook merge, check, remove); the cloud setup script runs it with `--user`. `hooks/agentio-packs-run.js`: runs a merged project hook only when the event concerns its project.
- The skills it calls (method references from github.com/mattpocock/skills and github.com/ayghri/i-have-adhd, MIT) are copied from the top-level `vendor/` into the flow skill's own `vendor/` folder in a target, each owner's LICENSE with them. Every other vendored skill installs only when `agentio.config.json` lists it under `"vendor"` (see `vendor/README.md`).
