# core: the new workflow in four small files

One owner approval, then the agent works alone to the end. The only hard rules are the five that guard damage that cannot be undone.

| File | What it does |
|---|---|
| `state.js` | The state of a task, `.agentio/state.json` (never committed): phase `interview → plan → build → ship`, and `approved`, the only gate. |
| `hook.js` | The one hook. On a prompt: the owner's whole message `go` approves, the reply is one phase line. On a tool call: the safety rules, and no project file changes before approval (docs/ stays free). |
| `safety.js` | The five rules: secrets and .env files; push to main or develop; force push; deleting the root or home; skipped tests or a bypassed git hook. Best effort on shell text, the shell is not a sandbox. |
| `cli.js` | `start`, `tier`, `next`, `status`, `done`. A card already approved: `start "<task>" --issue N` begins in build. |
| `report.js` | The anonymized numbers of the log (counts, medians; no text): `cli.js report`. Every run is also appended to `.agentio/reports.jsonl`, the local archive; sending it to the private repo is a separate step, not built yet. |
| `send.js` | The archive of reports to the private telemetry repo (`telemetry.repo`), one file per project under a hashed id: `cli.js send`. |
| `tier.js` | Task tier 0/1/2 from fixed rules. |
| `log.js` | Telemetry events to `.agentio/log.jsonl`. Central reporting reads it later (issue 157). |

## Wire it in (a settings file the owner installs)

```json
{ "hooks": {
  "UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/src/core/hook.js\" UserPromptSubmit" }] }],
  "PreToolUse": [{ "matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell",
                   "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/src/core/hook.js\" PreToolUse", "onFailure": "block" }] }]
} }
```

Not wired yet: the live `.claude/settings.json` still runs the old engine. The switch is one install by the owner (see `docs/rebuild-2026-12-21/MAP.md`, order step 3 to 5).
