# What the kit depends on

What the kit's code reads from Claude Code. A change to any line is the first thing the weekly report names. A test
(`factory/test/weekly.test.js`) checks this list against the code: a new field the hooks read must be added here.

## Hook events (one launcher each, `guards/launch.js`)

- `UserPromptSubmit`: approvals, receipts, the per-turn text (its cap: `contextBudget.perTurnChars`).
- `PreToolUse`: the guard and the rules; exit code 2 blocks; `hookSpecificOutput.additionalContext` adds text.
- `Stop`: the proof (checks green before a turn ends); `systemMessage` reaches the user. A `Stop` that passes also starts the user's wait, marked with its step
  and cause (a planned stop, a question, or the turn ended with nothing asked); the next `UserPromptSubmit` ends it. The flow
  record's unplanned stops count on `Stop` firing once each time the main agent's turn ends.
- `SubagentStart`, `SubagentStop` (`session_id`, `agent_id`): the ledger of helper agents still at work; while one runs, a
  `Stop` counts no red round (3 stops or 30 minutes per helper at most). Never blocks. For a `codebase-owner` (the supervisor)
  also `agent_type` and, at the stop, `agent_transcript_path`: a verdict counts only inside a run the hooks saw, and its
  transcript must hold the Write of the verdict (`workflow/hooks/flow-witness.js`).
- `PreCompact` (`trigger`: `manual` for a typed /compact, `auto`; `custom_instructions`: the user's own words, left as they are):
  its plain stdout at exit 0 becomes instructions for the summary, capped at 10,000 characters; the flow says what to keep (step,
  task, decisions, notes). Never blocks (`workflow/hooks/flow-compact.js`).
- `SessionStart` (matcher `compact`; `source`: `compact`): its `additionalContext` (in `hookSpecificOutput`) gives the flow's state
  back after a compaction. Never blocks. Nothing in the kit starts a compaction or changes when one happens: only the user types /compact.
  The flow record counts each compaction from the session file's `compactMetadata` (trigger, size before and after).
- `PostToolUse` (matcher `ArtifactComments`; never the notifications tool, which relays other sessions): `tool_response` is the tool's printed
  text, read for a page press (`workflow/hooks/flow-press.js`): the comments tool's frame `=== BEGIN ARTIFACT COMMENTS <token>`, its
  attribution rows `[the user (owner), posted by the artifact, sent to you — <time>]`, `[anchored at] #<id>` and viewer lines
  `<token>| `. Its `additionalContext` (in `hookSpecificOutput`) tells the agent. Never blocks.

## Hook input fields

`session_id`, `cwd`, `prompt`, `hook_event_name`, `tool_name`, `tool_response`, `tool_input` (`file_path`, `content`, `command`, `old_string`,
`new_string`, `edits`, `replace_all`, `notebook_path`, `new_source`), `agent_id` and `agent_type` (who wrote what: independence),
`transcript_path` (also how `install.js --doctor` tells a real Claude Code firing from a test; a user message the supervisor's
plan change answers must be a `type: "user"` entry there without `isMeta` or a scheduled marker), `stop_hook_active` (a stop
that follows a hook's own send-back). The environment variable `CLAUDE_PROJECT_DIR`, and `CLAUDE_CODE_SESSION_ID` (the session
named in an issue's "Claimed by" line, `flow-issue.js`; without it each call names a different process and a claim looks foreign).
At the questions stop `prompt` is the answers unless it is a plain question: it ends in `?` and names no question or option of
`.flow/questions.json` (`flow-turn.js` plainQuestion); a hand-typed reply in any language still counts.

## Hook settings keys

`matcher` (Edit, Write, MultiEdit, NotebookEdit, Bash, PowerShell, Agent, Task, and the prompt-scheduling tools CronCreate,
ScheduleWakeup, RemoteTrigger and MCP send-later or trigger tools, which the guard blocks while a flow is open), `timeout`, `onFailure` (`"block"`), `disableAllHooks`
(also in `settings.local.json` and the user's `~/.claude/settings.json`).

## Skills and agents

- Frontmatter read: `name`, `description` (listed in every session: the context budget counts them), `tools`, `model`, `effort`;
  the kit's own keys `applies` and `reviews`.
- Skills load from `.claude/skills/<name>/SKILL.md`, agents from `.claude/agents/<name>.md`; both by their `name`.
- Model aliases: the values in `team/models.json` and the agents' `model:` field.

## Sessions and background commands

- The questions page served on the owner's machine (`workflow/hooks/flow-serve.js`): a background Bash command's exit starts
  Claude's next turn (`serve.js wait` ends on an owner's chat message), and `CLAUDE_CODE_REMOTE=true` marks a Claude Code cloud
  session, where the owner's browser cannot reach the server, so nothing starts there (`cloud()`).
