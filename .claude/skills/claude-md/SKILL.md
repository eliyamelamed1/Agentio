---
name: claude-md
description: Use before adding, moving or deleting any instruction in AGENTS.md, CLAUDE.md, a skill, a hook or a gate: where a rule belongs, and the size budget for always-loaded files.
applies: any task
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Governing the instruction surface

`AGENTS.md`, `CLAUDE.md` and `.claude/CLAUDE.md` load in **every session, before any file is read**.
**`AGENTS.md` counts** even though Claude Code never reads it directly — `CLAUDE.md` imports it with
`@AGENTS.md` and the import expands at load time.

A model follows fewer rules the more rules it is given, and nothing tells you which ones were
dropped. Keep the always-loaded files short. This project's budget is
**{{config.contextBudget.alwaysLoadedChars}} characters** across the always-loaded files. Check their size
before you finish. If nothing enforces the budget yet, add a check when the files near it (rung 2 below).

## The placement ladder — stop at the first rung that binds

Never start at the bottom. A rule that depends on someone remembering it is on the wrong rung.

| Rung | Mechanism | Use when | Reliability |
|---|---|---|---|
| 1 | **Type / lint rule** | The mistake can be made unrepresentable or fail at author time | cannot be forgotten |
| 2 | **Test / gate** (`pre-commit`, `pre-push`, CI) | It can be checked mechanically | blocking |
| 3 | **Hook** (`.claude/settings.json`) | It must happen every time regardless of attention | always runs, costs no context |
| 4 | **Skill** | A procedure needed only in specific situations | loaded on match — free until then |
| 5 | **A line in CLAUDE.md** | **Last resort.** A cross-cutting *fact* | advisory |

**Worked example.** "Never use `var`" starts as a line in AGENTS.md. Turn it into a lint rule
(`no-var`) — rung 1. Nobody has to remember it, and nobody can forget it. "Run the formatter before
committing" is the same story: a pre-commit hook, rung 3.

## Facts stay, procedures leave

- **Facts belong in CLAUDE.md / AGENTS.md** — repo layout, the commands that work, domain
  vocabulary. Project context is exactly what an always-loaded file is for.
- **Procedures belong in skills** — "how to ship", "how to review", "the feature cycle".
- **"Never do this" belongs in a hook or a lint rule**, not a sentence.
- **Domain terms belong in a glossary file**, not in AGENTS.md.

## Before you add a line

1. Which rung is this really? If it is 1–4, put it there instead.
2. Does a skill already say it? Restating it resident makes the skill *less* likely to be read.
3. Is it a fact or a procedure?
4. Can you delete two lines to earn it?

## Before you delete a line

**No line leaves until the claim it makes is grep-provable in a named destination.** If it has no
home, either it stays, or you add it to the destination skill *in the same commit* so the two
cannot drift.
