# guards

Question it answers: what is blocked when a step is skipped?

## Two ways

The user types the whole message `flow trust` (the loose way, the normal one) or `flow strict` (the strict way); the way is kept in
`~/.claude/flow-state/way.json`, for every flow and project, with a receipt (`src/workflow/hooks/flow-loose.js`). No STATE verb sets it,
and an agent write to the state home is blocked. In the loose way a block that only slows the work becomes a record: the hook lets
the call through and writes it into the flow's record (`state.loosened`), and the result page lists every record first, grouped,
riskiest first, or is refused. The safety list blocks in both ways: secrets and env files, a push to main, a force push, `rm -r` on
a root, a skip written with the file tools into a committed or locked test file (`.skip`, `.only`, `.todo`, `xit`, `{ skip: ... }`,
`{ todo: ... }`, `t.skip()`, `pytest.skip`, `skipif`, `xfail`; in the loose way the agent's fix of its own locked test that adds one is
also refused and kept for the end), bypassed git hooks, the live kit and the hooks' records, the approval records and receipts, a hook run by
hand, a nested or scheduled Claude, a reviewer reviewing its own work, project changes before the plan approval. With no flow open,
`flow-first` in the loose way frees the files of the flow that just closed, and records any other second or new file in the state
home (the next flow takes it into its record); its PreToolUse line asks the agent to name those files in the same reply.
A command the guard cannot read runs in the loose way only when the command itself is no variable, `eval` or `sh -c "$X"`, no shell
reads its program from a pipe, and its text (as typed, its pieces joined, its quotes taken out) names none of: the `.flow` records,
`.claude` or `claude`, the state home and its receipts, a hook or guard file, `.git`, CI, the config or a `.env` file, `git push`
(so also a force push or a push to main), a bypassed git hook (`--no-verify` or git's abbreviation of it, `commit -n` also as a list
item, `HUSKY`, `HUSKY_SKIP_HOOKS`, `SKIP_HOOKS`, `core.hooksPath`), a delete of a root (`rm -r`, `rmSync`, `rmtree` of `/`, `..`, `~`,
`.`, the working folder as `cwd()`, `getcwd()`, `resolve()`, `curdir`, `$PWD`, `env.PWD`, `environ['PWD']` or `getenv('PWD')`, or the
project root's path), a locked test
by its file name, text built from codes, or code read from elsewhere and run. A secret in the line blocks in both ways (the `secrets`
rule reads every command); a skip added by a shell command is read in neither way (`no-skip-tests` reads the file tools). That is a
text check, not a sandbox: a script that hides its names well enough still runs.

## One launcher per event

`.claude/settings.json` holds one command per event: `node .claude/guards/launch.js <Event>` for `UserPromptSubmit`,
`PreToolUse` (Edit, Write, MultiEdit, NotebookEdit, Bash, PowerShell, Agent, Task), `Stop`, and `SubagentStart`/`SubagentStop`
(15 s each: the ledger of helper agents still at work, so a stop while one fixes counts no red round; on unless the owner sets
`flow.helperPause` to false in agentio.config.json; and the log of each supervisor run, for the result page), and `PreCompact` /
`SessionStart` (matcher `compact`; 15 s each: text only, never a block, capped at 10,000 characters and logged: what a compaction's
summary keeps, and the flow's state given back after it; nothing starts a compaction). In one node process it runs
the rules of `src/guards/rules/` in a fixed order: the workflow engine (flow-turn, flow-guard, flow-proof), the independence guard,
then the generic rules (by name; flow-first after them, the pre-push gate last).

- **One answer.** The first block wins: exit 2, one reason on stderr, starting with the rule's id (`[secrets] Blocked: ...`).
  A flow block names the way out (the Edit or Write tool, a `STATE` command) and says to note a wrong block in `.flow/LATER.md`;
  no flow-guard block sends the agent to the user. Two generic rules still do: `force-push` and `rm-root` say to ask the user.
  Every rule still runs once and is logged; the heavy one (the pre-push gate) is skipped once something blocked.
- **Fails safe.** A rule that throws blocks a tool call; on a prompt or a stop it is skipped with one line.
- **Time.** Under 150 ms per event with node start (tested); the pre-push gate adds the project's own checks (see below).
- **Timeouts.** UserPromptSubmit 15 s, PreToolUse 300 s with `"onFailure": "block"` (a guard that times out or crashes blocks the
  call; Claude Code v2.1.295+, older ones ignore the key), Stop 900 s (the flow's proof; `onFailure` has no effect on Stop).
- **Text per turn.** Capped by `contextBudget.perTurnChars` (2000: the measured worst case, a project in build with an approval
  answer and one alarm, is about 1,330 characters plus paths). By priority: (1) the answer to the user's own approval-type action and
  any refusal of it, (2) alarms (SEAL BROKEN, KIT CHANGED, files changed outside the task, a damaged state): never dropped, even past
  the cap; (3) the flow's phase text and one-line notices, (4) everything else: shortened to the lines that fit, or dropped. One
  line names what was shortened or dropped; the firings log marks it `dropped`.

## What is caught, and when

Generated from `src/guards/layers.json` (`node src/guards/context.js --rules --write`), which `docs/guide.html` reads too:

<!-- layers -->
| | What |
|---|---|
| **Blocked before** (a rule reads the tool call) | The flow's locks (plan, tests, task files, the kit; in the loose way, after the plan approval, a locked test of the agent's own, a file outside the task and an unreadable command go through and are recorded, and so does a second file with no flow open); Claude's transcripts and the hooks' own records (`~/.claude/flow-state/`), flow or not; a hook, the launcher or a script file that mentions them run by hand (not the kit's own read-and-generate scripts, by exact path and as committed; one test file runs through `node run-tests.js --only <file>`); a rule switched off in `agentio.config.json` by the agent; secrets written or typed; force-push; skipped checks; a push to the main branch the user did not ask for; `rm -r` on a root; printing or sending `.env`; a skip added to a committed or locked test; a push while a check is red; a spawn on another model than `team/models.json` gives its role or task (`model ok` allows one); with no flow open in a code repo, a second or a new file (`flow off` allows the session); UI work leaving verify, simplify or review without a desktop and a phone screenshot taken after the last UI edit (`.flow/screens.json`, the flow engine). |
| **Caught after** (fingerprints kept out of the repo) | The seals (locked tests, the tree before approval, the plan); the kit and its guards changed during a flow; in build and later, files changed outside the task (`scope ok` accepts them); a review record changed outside a recorded write. |
| **Visible afterwards** (receipts) | Every accepted approval (`ok`, `kit ok`, `seal ok`, `scope ok`, `push ok`, `rules ok`, `model ok`, `flow off`, `flow trust`, `flow strict`, `/flow reset`, other `/flow` commands, answers): one line in the same turn, and a record with time, prompt and session that `flow-state.js status` lists. A forged approval shows there. |
| **Not caught** | See the limits in [`workflow/INSTALL.md`](../workflow/INSTALL.md#limits-honestly): a program that hides what it does; a process the agent started that pipes a prompt into a hook (not refused: its receipt shows it); the Read tool on `.env`. |
<!-- /layers -->

### Known limits of the shell guard

The shell guard reads command text; it is not a sandbox. `src/workflow/hooks/test/guard-probes.test.js` lists every bypass it closes. Known
spellings it does not read, left to the seals and the result checks:

- ANSI-C quoting in a path: `$'\x66low-state'`.
- `$PWD/…` (or another variable the guard does not know) after a link made on the same line.
- `bash -O extglob` patterns: `@(…)`, `+(…)`, `!(…)`.
- `git -C <the state folder> init` and other git commands that write into the folder they are pointed at.
- A hard link made by a program the guard does not know, then written in a later call.
- `shopt -s nocaseglob` set in an earlier call: it is read only from the same command line.
- A renamed binary (`busybox_x`, a copy of `rm` under another name): the guard reads commands by name.
- Collating names longer than one character in a bracket expression (`[[.space.]]`, `[[.hyphen.]]`).
- `CDPATH` set in an earlier call: the hook sees only its own environment and the line itself.
- The owner's own acts on a task's issue (the comment `approved`, taking `On hold` off; `no-bypass`): only `gh` forms that spell
  the word or the label on the command line are read. A body read from a file (`--input`, `--body-file`), `gh api graphql`, `curl`
  with a token, another program, a comment tool that is not the shell (an MCP tool) or a repointed `origin` are not. The approval
  itself is read from GitHub by this hook, in Claude Code's own environment, never by the agent's `STATE start` command (whose PATH
  is the agent's); a stand-in `gh` put in a folder that is already on Claude Code's own PATH is still not seen. In a cloud session
  GitHub itself marks an agent's comment as made through an app, so it never counts; on the owner's own computer the receipt
  names the comment (`STATE status`).

## The rules

Generated from `src/guards/rules/` (`node src/guards/context.js --rules --write`):

<!-- rules -->
| id | event | applies | default | in agentio.config.json "rules" | what it blocks or says |
|---|---|---|---|---|---|
| flow-turn | UserPromptSubmit | any task | on | cannot be switched off | The flow's step list and the user's approvals: an approval is the whole message, and each one leaves a receipt |
| flow-guard | PreToolUse | any task | on | cannot be switched off | Plan lock, test lock, task files, the kit and Claude's transcripts; hooks or kit scripts run by hand |
| flow-proof | Stop, SubagentStart, SubagentStop | any task | on | cannot be switched off | No end of turn while the checks are red, a seal is broken or files changed outside the task |
| independence | PreToolUse | any task | on | cannot be switched off | Records who wrote what, so a review by its own author is refused |
| agent-model | PreToolUse, UserPromptSubmit | any task | on | "agent-model": false | A spawn on another model than its role or task row in team/models.json ("model ok" allows one) |
| config-rules | PreToolUse | any task | on | cannot be switched off | An agent write that switches a rule off in agentio.config.json (only the user may) |
| env-files | PreToolUse | any task | on | "env-files": false | Printing or sending a .env file from the shell (loading it is fine) |
| flow-compact | PreCompact, SessionStart | any task | on | "flow-compact": false | At a compaction: tells the summary what to keep (step, task, decisions, notes) and gives the flow's state back after it; never blocks |
| force-push | PreToolUse | any task | on | "force-push": false | git push --force, -f, --force-with-lease, +ref or --mirror |
| no-bypass | PreToolUse | any task | on | "no-bypass": false | --no-verify, commit -n, HUSKY=0, core.hooksPath, a raw gh pr merge (only STATE ship merges), gh api writes to branch protection or rulesets. The owner's own acts: the comment "approved", On hold off |
| no-poll | PreToolUse | any task | off | "no-poll": true switches it on | sleep over 30 s, or a sleep inside a loop (off by default) |
| no-skip-tests | PreToolUse | code only | on | "no-skip-tests": false | An edit that adds skip, only, todo, fixme or xit to a test that exists in git HEAD or is locked |
| push-main | PreToolUse, UserPromptSubmit | any task | on | "push-main": false | A push to branches.main that the user did not ask for ("push ok" allows one, for one project, for 10 minutes) |
| rm-root | PreToolUse | any task | on | "rm-root": false | rm -r on /, ~, the project root, a folder above it, or a bare variable |
| secrets | PreToolUse | any task | on | "secrets": false | A key, token or password written into a file (not .env) or put into a command; documented examples are fine |
| weekly-check | UserPromptSubmit | any task | on | "weekly-check": false | Once a week, with no flow open: one line to run the weekly-check skill ("weekly skip" postpones it); otherwise no text |
| flow-first | PreToolUse, UserPromptSubmit | code only | on | "flow-first": false | With no flow open in a code repo, a second file or a new file edited in one session ("flow off" allows the session; the loose way records it instead and frees the files of the flow that just closed) |
| prepush | PreToolUse | any task | on | "prepush": false | A git push while a check (commands.test, typecheck, lint) of the pushed project is red |
<!-- /rules -->

Switch a rule off for one project in its `agentio.config.json`: `"rules": { "no-poll": true, "rm-root": false }`. Only the user
does. A switch-off counts only once the user says `rules ok` (the whole message; `rules ok <name>` in a home with several projects
waiting): until then the rule stays on and every prompt says `agentio.config.json switches off: <ids>. Say \`rules ok\` to accept (or
restore the file).` The accepted set is kept out of the repo per project, with its receipt (`rules-off.js`); switching a rule back
on needs nothing, and a later switch-off asks again. This checks the result, so no shell spelling gets around it. An agent write
that turns a rule off (or takes a `true` away) is also blocked by `config-rules`, flow or not, with the reason (other keys stay
editable), and every prompt carries one line naming the rules that are off. In a home a
project's own config wins over the home's. A rule tagged `code only` does not run while the open flow is a research task (with
no flow open it runs: each one is harmless without a flow). The engine's four rules are the flow's safety: a key for one of them
is ignored and every prompt says so in one line. `config-rules` cannot be switched off either.

## Approvals and receipts (`receipts.js`)

The defence is that a forged approval is SEEN, not that a prompt is refused: a real user approval is never refused, delayed or lost.
The hooks docs (https://code.claude.com/docs/en/hooks, checked 2026-12-05) list the UserPromptSubmit input (session_id,
transcript_path, cwd, permission_mode, hook_event_name, prompt) and say the hook also fires on turns Claude Code starts itself (a
scheduled task, a background sub-agent reporting back, a message from another session), with no field that tells them apart. So:
- **Form.** An approval counts only when the whole message is the approval phrase (`ok`, `ok a`, `push ok a`, `/flow reset` ...).
  A report that merely contains "ok" approves nothing.
- **Receipt.** Each accepted action is written to `~/.claude/flow-state/<project id>.receipts.jsonl` (time, the prompt cut to 80
  characters, the session) and the same turn says it in one line: `[flow] Approved by the user's message: the plan of project a.`
  `flow-state.js status` lists the flow's receipts. The guard blocks every agent write to that folder and to Claude's transcripts
  that it can read on a command line or a file tool's path. Limit: a script file the agent writes and runs is read only for its
  text (a tripwire on the kit's module names, the records' guards, Claude Code and its Agent SDK); a disguised one can still write
  there, since the kit does not switch on Claude Code's sandbox. Turn the sandbox on, with `~/.claude/flow-state` and the project's
  `.claude/` denied for writes, for a hard wall.
- **Scheduled prompts.** While a flow is open the guard blocks the tools that schedule a prompt into Claude Code (CronCreate,
  ScheduleWakeup, RemoteTrigger, an MCP send-later or trigger tool; all in the PreToolUse matcher), and remembers any use of them
  with no flow open: a message from a session that scheduled one never backs a supervisor's plan change.

## The pre-push gate (`prepush.js`)

Runs `commands.test`, `typecheck` and `lint` of the project being pushed (a push inside `projects/<x>` runs that project's).
A recent green record lets the push through at once: the flow's verified tree equals the tree now, or a green gate run (or
`node .claude/guards/prepush.js --run` in the project folder) was recorded for this tree (out of the repo). Otherwise the checks run
with a deadline of 270 s (the PreToolUse timeout less 30 s: a timed-out hook would not block); past it the push is blocked with the
command to run by hand. Red: the push is refused with the failing check's last meaningful lines (no stack frames, at most 15). None set: allowed, with one line. One heavy run at a time (a lock folder in the
temp folder; a dead holder's lock is cleared). `node install.js --git-hook <repo>` adds a real git `pre-push` hook that runs the
same gate; a hook that is not ours is never overwritten.

## The context budget (`context.js`)

`node src/guards/context.js [dir]` counts what loads on every turn: the rule files (`CLAUDE.md`, `CLAUDE.local.md`,
`.claude/CLAUDE.md`, `AGENTS.md`, `~/.claude/CLAUDE.md` and their `@imports`), every skill and agent name and description, and
the hooks' text with and without a flow open. Over a `contextBudget.*` value it exits 1 and names the biggest sources and the one
added last. `node install.js --check` prints it as a warning; the kit's own tests fail on it.
Honest limit: Claude Code lists every skill's description in every session, whatever the task. What the kit controls is which
guides the flow tells the agent to use: a research task is told to skip the `code only` ones.

## The firings log (`firings.js`)

One JSON line each time a rule blocks, adds text or fails, in `~/.claude/flow-state/<project id>.firings.jsonl` (the id is the
flow state's): `at`, `session`, `event`, `tool`, `rule`, `outcome` (`blocked`, `context`, `dropped`: text the per-turn cap left out, `error`), `reason` (secrets removed, at
most 300 characters). Capped at 512 KB: past it the newest half is kept.

## Independence

`independence.js`: who wrote it does not review it. The rule and its two modes: [../team/INDEPENDENCE.md](../team/INDEPENDENCE.md).
Installed as `.claude/hooks/independence.js`; the launcher records who writes what once every rule let the call through.
The same records let the supervisor settle what would need the user mid-flow (`src/workflow/hooks/flow-supervisor.js`): one fix to a
wrong locked test (`.flow/UNLOCK-<task>.md`, then `STATE unlock <file>` opens the test for that text only), an open decision within
the approved plan (`.flow/SETTLE.md`, then `STATE settle`), a plan change the user's own kept message asked for (`.flow/REPLAN-OK.md`,
then `STATE replan --supervisor`). The signer is the supervisor: its agent type is exactly
`codebase-owner`, it wrote nothing in the flow, and every codebase-owner definition Claude Code may load (every `.claude/agents/`
from the project up to the file system's root, their subfolders, the user's, `$CLAUDE_CONFIG_DIR/agents`, the managed folder) is
the one the kit installed, at a place the kit installs to, by the install manifest's hash; any `.claude/agents/` and
`agentio-installed.json` is locked during a flow (`src/workflow/hooks/flow-roles.js`). The verdict also needs the supervisor's run as
the hooks saw it (`src/workflow/hooks/flow-witness.js`): SubagentStart before its write and SubagentStop after, in one Claude Code
session and, on Linux, one process, the role unchanged at both ends, and the run's own transcript holding the Write of exactly that text; the
verdict's process must be, on Linux, the one of the user's plan approval (a resumed nested session shares the session id, not the process).
The result page says for every verdict whether its run was seen. (No run is asked for only where no settings file wires our
SubagentStop and the flow has no run ledger at all, an older install; the page then says the run was not seen.) A plan change answers only a kept message that Claude Code's
transcript holds as a plain user entry, from a session that scheduled no prompt; the in-repo `.flow/state.json` keeps its sha256
only. Strong mode only, one verdict per point, a refusal final (a refused question is parked). On by default; `flow.supervisor:
false` in agentio.config.json switches it off, `flow.agentUnlock: false` only the unlock; `config-rules` blocks an agent write that
changes either key, `flow.helperPause` or `flow.localTests`, and a switch that is false when the flow opens (or read false since) stays false until
it closes, whatever a git move does to the file. Between flows the config is read as it is.
Honest limits: the main agent starts the supervisor and writes its request. While a flow is open flow-guard blocks a nested Claude
Code session in every spelling it can read (`claude -p`, `--agents`, `-c`, `--resume`, `--session-id`, `@anthropic-ai/claude-code`
at any version through npx or `npm exec`, `node .../claude-code/cli.js`) and a script whose text names Claude Code, its Agent SDK,
the kit's modules or the records' guards by their path. The process check reads Linux's `/proc` (flow-witness.js): on macOS and
Windows every pid is unknown and only the session is checked, so there a resumed nested session is stopped by the guard's
command-line block alone. What stays possible: the agent has a shell, and the kit does not switch on Claude Code's
sandbox, so a script of its own with its text disguised can still append the authors log, the run's start and stop and a
transcript, or use the Agent SDK with `resume` to sign in this session. Each is one more record to forge, and the page shows the
runs the hooks saw; Claude Code's sandbox with `~/.claude/flow-state` and the project's `.claude/` denied for writes closes it.
