# What the kit depends on

What the kit's code reads from Claude Code. A change to any line is the first thing the weekly report names.

## Hook events (one hook, `core/hook.js`)

- `UserPromptSubmit`: `prompt` (the owner's whole message `go` approves); plain stdout at exit 0 is added to the turn.
- `PreToolUse`: the safety rules and the no-change-before-approval rule; exit code 2 blocks; `onFailure` (`"block"`) makes a crashed hook block.

## Hook input fields

`prompt`, `cwd`, `tool_name`, `tool_input` (`file_path`, `notebook_path`, `command`, `content`, `new_string`, `edits`). The environment
variable `CLAUDE_PROJECT_DIR`.

## Hook settings keys

`matcher` (Edit, Write, MultiEdit, NotebookEdit, Bash, PowerShell), `onFailure` (`"block"`), `disableAllHooks`.

## Skills and agents

- Frontmatter read: `name`, `description` (listed in every session: the context budget counts them), `tools`, `model`, `effort`;
  the kit's own keys `applies` and `reviews`.
- Skills load from `.claude/skills/<name>/SKILL.md`, agents from `.claude/agents/<name>.md`; both by their `name`.
- Model aliases: the values in `team/models.json` and the agents' `model:` field.
