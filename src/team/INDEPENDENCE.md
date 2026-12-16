# Independence: who wrote it does not review it

## The rule

A plan, code, a page or a research result is reviewed by an agent that did not write it. The reviewer gets the artifact
and the task, never the author's reasoning. The author never edits the review record.

This is the one place the rule is written. The flow skill, its review prompts, the chat pack and the role files point here.

## How it is enforced (`guards/independence.js`, through the flow's hooks)

| Artifact | Review record | Checked when |
|---|---|---|
| The plan: `.flow/plan.json`, `.flow/tasks.json` | `.flow/PLAN-CRITIC.md` | the user's ok on the plan (flow-turn): no approval until it passes |
| Code (feature, bug, refactor) or the result (research): every project file outside `.flow/` | `.flow/REVIEW.md` | `STATE next` in the review phase, PASS and FAIL alike |
| A page (the explain page, a design) | none | the rule only: a fresh page critic (`user-advocate`), by the prompt |

Every record starts with one signed header of 4 lines per reviewer, at the top of the file (a header further down, in a code
fence or a quote, does not count):

```
Reviewer: <a role from team/roles whose reviews: list covers the class>
Model: <the model the reviewer runs on>
I did not write this.
Reviewed: <plan | code | result> <hash printed by STATE hash>
```

Checked in both modes: the header is there; the hash is the artifact **now** (a review of an older version is stale and
refused, so a plan changed after its critic needs a fresh critic; `STATE plan-diff` gives that critic only what changed);
the role's `reviews:` covers the class; and **the record is what the reviewer intended to write**. At `PreToolUse` the guard
takes the new content from the tool input (`Write`: `content`; `Edit` / `MultiEdit`: the edits applied, in order, to the last
intended text) and keeps its hash and text out of the repo; an edit that cannot be applied records nothing new (the call fails
too). At acceptance the record on disk must hash the same (CRLF read as LF, trailing spaces and the final newline ignored, so an
editor or git that tidies whitespace is no false refusal). Anything else changed it (a script file, a background watcher that
flips FAIL to PASS between the write and the next hook event): "the review record changed outside a recorded write — the
reviewer must write it again". The record is written with `Write` or `Edit`: a shell write (redirect, heredoc, `tee`) or a
`NotebookEdit` to a record file is blocked by flow-guard, because its content is not known beforehand.

A role's `reviews:` comes from the kit's `team/roles.json` (installed as `.claude/team/roles.json`, generated from the roles).
A project's own agent file counts only when the installer put it there and the kit still has that role, or when it is a role of the user's own name that says
`reviews:`. No role both writes and reviews a class (`node src/team/lib.js --check`).

**Strong mode** adds identity. flow-guard records, out of the repo (`~/.claude/flow-state/<project>.authors.jsonl`), who
wrote each file during the flow: the hook input's `agent_id`, or `main` when there is none. A record is refused when one
of its writers also wrote what it reviews. A `Write` of the whole record starts its writer list again (the earlier text is gone).

**Mode, detected at run time:** strong once any write in this flow carried an `agent_id` (from then on a write without one
can only be the main agent's); weak before that. The mode is said in one line when a review is recorded.
**The main agent is never the reviewer.** It runs the flow: it has seen the author's reasoning and the other reviews. In strong mode a
review or critic record (REVIEW.md, REVIEW-security / -second / -page, PLAN-CRITIC.md, a research result's review) whose final writer
is the main agent is refused: "the main agent runs the flow, so it cannot be the reviewer: spawn a reviewer agent". Factory on or off.
A flow with no sub-agent at all (weak mode) is not affected.
**Weak mode proves freshness and intent, not identity:** the main agent could sign a header itself.
**An unlock of a wrong locked test** (`.flow/UNLOCK-<task>.md`, then `STATE unlock <test file>`, `workflow/hooks/flow-unlock.js`) is
signed by the supervisor: an agent whose type is exactly `codebase-owner`, its role file the one the kit installed, unchanged, that wrote no code or test in this flow and is not the main agent, with one `Write` of the whole record;
strong mode only (weak mode refuses), one verdict per test, a refusal final, bound to the sha256 of the exact new text and its changed lines. The same holds for its other verdicts (`.flow/SETTLE.md`, `.flow/REPLAN-OK.md`; `workflow/hooks/flow-supervisor.js`). On unless the owner sets `flow.supervisor` (or, for the unlock only, `flow.agentUnlock`) to false in agentio.config.json.

## What the platform gives us (checked 2026-12-05)

Sources: https://code.claude.com/docs/en/hooks and https://code.claude.com/docs/en/sub-agents
(docs.claude.com/en/docs/claude-code/* redirects there).

- Every hook gets `session_id`, `transcript_path`, `cwd`, `hook_event_name` (plus `prompt_id`, `permission_mode`, `effort`
  on some events). `agent_id` ("the subagent or in-process teammate the hook fires in") and `agent_type` (the agent's
  name) identify the agent.
- "When a subagent calls a tool, tool events such as `PreToolUse` and `PostToolUse` fire the same configured hooks as in
  the main conversation, and the input carries the `agent_id` and `agent_type`".
- `PreToolUse`: `tool_name`, `tool_input`, `tool_use_id`. `PostToolUse`: the same plus `tool_response`, `duration_ms`.
- `SubagentStart`: `agent_id`, `agent_type`. `SubagentStop`: `agent_id`, `agent_type`, `agent_transcript_path`,
  `last_assistant_message`, `stop_hook_active`. `Stop` and `UserPromptSubmit` name no agent.
- Hooks can be declared in an agent's frontmatter (`hooks:`); they run only while that agent runs, and a `Stop` hook
  there becomes `SubagentStop`. Agent frontmatter also takes `model` (alias or full id) and `effort`.

## What we rely on

- A sub-agent's `Write`/`Edit`/`Bash` calls reach flow-guard (PreToolUse) with its `agent_id`.
- The main agent's calls carry no `agent_id` (the docs list it for sub-agents and teammates; a session started with
  `--agent` gets an `agent_type`, which we do not use).
- We record at PreToolUse, after the guard allowed the call, so a call that then fails still counts as a write: stricter,
  never looser. The record's hash is of the intended content from the tool input, not of the disk afterwards, so no later
  hook event is needed and nothing that lands in between can be recorded as the reviewer's.

## What we could not confirm

- That `agent_id` is absent on every main-agent call in every version: the docs do not say so in words.
  If the main agent ever got one, it would look like a separate agent and could pass as its own reviewer.
- That a sub-agent always gets a fresh `agent_id` (a resumed sub-agent may keep its old one; that is still not the author).
- Writes the guard cannot see (a script file that writes files, a tool other than Write, Edit, MultiEdit, NotebookEdit,
  Bash, PowerShell) are not recorded. The seals and the review hash still catch a changed artifact (a script file can still
  change code); the intended-content hash catches a changed record.
- Two agents at once: an edit is applied to the last intended text; if another agent's write landed in between, the bytes on
  disk differ from it, the record is refused and written again. Stricter, never looser.
- A fresh agent that re-writes a record word for word (a `Write` of the same text) becomes its only writer: the hooks prove
  who wrote the bytes, not who thought them.

## The chat pack

Chats have no hooks: the rule is a checklist line there (reviewer = a fresh agent given the artifact only).
