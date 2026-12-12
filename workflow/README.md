# workflow

Question it answers: which phases does one task pass, in what order?

One engine, the `/flow` command. The flow calls you 3 times (questions, plan, explain); hooks make sure no phase is skipped. Red checks and failed reviews the agent fixes itself (6 and 4 rounds); a change you ask for mid-flow updates the plan in place (`replan`).

**Two ways.** You type the whole message `flow trust` (the loose way, the normal one) or `flow strict` (the strict way); it holds for every flow until you type the other. In the loose way, past a rule that only slows the work the agent acts and the hooks record it; the result page starts with that list ("What I did past a rule", written by the system, grouped, riskiest first), and a page that leaves one out is refused. Tests run at fixed points with a time limit the system sets (240 to 900 seconds), a failed review is fixed in place (2 review rounds), a wrong test of the agent's own is fixed by it (never fewer checks), a change you write mid-work is shown at once for one ok, and a change across files with no flow open is recorded and named in the same reply. The safety list blocks in both ways: secrets, pushing to main, skipped tests, the live kit and its records, the approval records, a hook run by hand, a reviewer reviewing its own work, project changes before the plan approval. The rest of this page is the strict way.

In between, the agent does not call you. A file the plan missed: it adds it with `STATE extra <file> "<why>"` (never a file that checks its own work). A wrong locked test, an open decision, a plan change your own message asked for: the supervisor (the kit's `codebase-owner` role, unchanged, checked by the hooks) settles it with a signed verdict, then `STATE unlock <file>`, `STATE settle` or `STATE replan --supervisor`; your /flow unlock still works. On by default; `flow.supervisor: false` in agentio.config.json switches it off, `flow.agentUnlock: false` only the unlock. What only you can give (a password, an access, a push or publish, spending, deleting your data) and a plan change beyond your words: `STATE park`, at most 3; the agent finishes the rest. The result page starts with what the supervisor decided, then the parked points and the extra files. Honest limit: the agent starts the supervisor and writes its request.

| Task type | Phases |
|---|---|
| `feature` | questions → plan → tests → build → simplify → verify → review → retro → explain (simplify runs the changed-files checks; verify the full set) |
| `bug` | questions → reproduce → tests → build → verify → review → retro → explain |
| `refactor` | questions → plan → tests → build → verify → review → retro → explain |
| `research` | questions → plan → work → review → retro → explain (no red test, no build) |

Every type starts by interviewing the user (questions, shown as `1 Interview`): at least one question, in plain words; each option lists its advantages and disadvantages, the agent marks its pick, nothing is pre-selected.

**Reply check.** The Stop hook sends back a reply that breaks the ADHD rules (`hooks/flow-style.js`); a prompt asking for length ("in full", "walk me through", or a phrase listed in `agentio.config.json` under `style.longWords`, any language) skips it.

**Status line.** `hooks/flow-statusline.js` keeps the phase list on screen (`1 Interview ✅ · [2 Plan] · 3 Tests first ...`). Turn it on in `~/.claude/settings.json`: `"statusLine": { "type": "command", "command": "node \"<repo>/.claude/hooks/flow-statusline.js\"" }`; `--then "<command>"` passes the same input to a status line you already have.

Every flow ends with one decision record in the project (`flow-state.js decision`, from `.flow/decision.json`) or an explicit `decision --none "<reason>"`; the plan in `.flow/` is throwaway (the folder ignores itself). A flow may carry a factory card (`../factory/`).

A plan names what else the change can break and how we will notice (`spec.canBreak`); the page builder refuses a feature, bug or refactor plan without it. A plan and a result are reviewed by an agent that did not write them.

| Where | What |
|---|---|
| `hooks/` | The three hooks (turn, guard, proof), `flow-state.js` (phase changes) and their helpers |
| `skills/flow/` | The skill: `SKILL.md` (the phases), `pages.md`, `review.md`, `retro.md`, the page builders and their tests |
| `skills/flow-chat/` | The same flow for Claude app chats (no hooks there) |
| `INSTALL.md` | Install, commands, protection, limits |

The method skills the flow calls come from the top-level [`vendor/`](../vendor/) (other people's skills, with their licenses). Installed into a target these become `.claude/hooks/flow-*.js` and `.claude/skills/flow/`. Engine tests sit beside their code (`hooks/test/`, `skills/flow/test/`); tests for the move and the plan page are in `test/workflow/`; `node run-tests.js` at the repo root runs all of them.
