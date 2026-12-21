# Install

```
node install.js --home            # this kit's own folder: copies to .claude/, wires the hook
node install.js <repo>            # another repo
node install.js --check <repo>    # is the copy what the sources would install
node install.js --doctor          # one line per check
node install.js --remove <repo>   # take the hook out of settings.json (files stay)
```

What lands in `<repo>/.claude/`: `core/` (the hook, state, safety rules, CLI), `guards/secrets.js`, `skills/flow/`, the guides as skills, the roles as agents, the factory and its skills. The hook is wired in `.claude/settings.json` on the prompt and on tool calls (Edit, Write, Bash and the like). Restart Claude Code after installing.

Use: describe a task, answer the few questions, read the plan, type `go` (the whole message; `ok` and `approve` also work). The agent then works alone to the end.

`agentio.config.json` is created once and never overwritten: commands, paths, branches, language, `vendor` list, `contextBudget`.
