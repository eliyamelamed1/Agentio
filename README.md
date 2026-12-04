# Agentio

A kit for working with coding agents on tasks that need planning. Claude Code only; the hooks are guard rails, not a sandbox.
You stop three times; the agent does the rest, and hooks make sure no step is skipped.

```mermaid
flowchart LR
  Q["1 · Questions<br/>you answer"]:::you --> P["2 · Plan page<br/>you approve"]:::you
  P --> T[Tests first] --> B[Build] --> V[Verify] --> S[Simplify] --> R[Review<br/>fresh agents] --> L[Retro]
  L --> X["3 · Explain page<br/>you check"]:::you
  classDef you fill:#fdeee2,stroke:#a8400a,color:#1a2424
```

## What is in it

| Folder | What | Status |
|---|---|---|
| [`flow/`](flow/) | `/flow`: the skill, 3 hooks + a state script, the page builder, a version for Claude app chats | Ready · 98 tests |

Roadmap: a card-based factory workflow with role agents and gates, and reusable skills and roles.

## /flow in one minute

- **Starts by itself** when you describe a task that needs planning. `/flow <task>` forces it.
- **Questions page**: a few questions with clickable options. Copy your answers back.
- **Plan page**: every item reads *what we solve → today → what I suggest → after → proof*, one screen each. You reply `/flow ok`.
- **Tests first**: the agent cannot edit code until the task's test ran red. Approved tests are locked.
- **Proof**: the agent cannot end its turn while tests, typecheck or lint are red.
- **Review**: fresh agents (code + security) sort findings into fix and skip-with-reason. You see only what got fixed.
- **Retro**: the agent writes its own lessons and turns a repeated one into a rule.
- **Explain page**: summary with real numbers, the changes in the order the code runs, the review, a lesson card with a quiz, and one check for you to do by hand.

Task types: `feature`, `bug`, `refactor`, `research`. Every reply starts with the step list and ends with a `🔴 Need you` line only when it needs you.

## Install

Node 18+, Claude Code. Offline, no dependencies.

```bash
git clone https://github.com/eliyamelamed1/Agentio
cd Agentio/flow
node install.js      # copies to ~/.claude and adds 3 hooks to settings.json
node run-tests.js    # optional: 98 tests
```

Restart Claude Code and describe a task. Details, commands and limits: [`flow/INSTALL.md`](flow/INSTALL.md).
For Claude app conversations (no hooks there): zip `flow/skills/flow-chat` and add it as a skill.

## Honest limits

- Hooks stop the normal shortcuts. They are not a security wall: a determined agent can still get around them.
- Tested by calling the hooks the way Claude Code calls them. Run the 2-minute check in `INSTALL.md` on your setup.

## Credits

Method skills (grilling, spec, tickets, TDD, code review, retro) from [mattpocock/skills](https://github.com/mattpocock/skills), MIT.
Reply style from [ayghri/i-have-adhd](https://github.com/ayghri/i-have-adhd), MIT.

MIT © 2026 Eliya Melamed
