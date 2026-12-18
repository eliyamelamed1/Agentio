---
name: flow-chat
description: Runs a task that needs planning inside a Claude app conversation, from questions to a verified result, with three stops for the user (questions, plan, explain). Use whenever the user gives a task that needs planning or thought (a feature, a design, a page or tool to build, research, a decision, a plan), or says "flow". Start it without being asked. Not for quick questions, small edits or casual chat.
---

# flow-chat

The same flow as `/flow` in Claude Code, for conversations. There are no hooks here, so nothing blocks a skipped step: this checklist is the gate. Before each stop, go through `checklists.md` line by line and do not show the user anything that fails a line.

The two ways of Claude Code (`flow trust`, the loose way; `flow strict`, the strict way) need the hooks that record what the loose way lets through. A chat has none, so it keeps the rounds below and never goes past a rule; the safety list (secrets, pushing, skipped tests, a reviewer reviewing its own work) holds here too.

## Every reply while a flow is open

1. The step list of this task's phases: done ✅, the current one marked `(Current)`.
2. One short line: what you did or do next.
3. Only if the user must act: `🔴 Need you: <under 12 words>`, then stop.

Short, answer first, plain words (apply the user's i-have-adhd preference). Talk in the user's language; specs and pages are in English. Never ask "should I continue?".

## Start

Decide alone whether the message needs the flow. If yes, say in the first line: `Flow: <type>`. The user can answer "no flow" or "type <name>".

| Type | Use for | Phases |
|---|---|---|
| build | a page, tool, script, document or design to make | questions → plan → build → verify → review → retro → explain |
| research | research, comparison, a decision | questions → plan → work → review → retro → explain |
| code | code in a repo the conversation can reach | questions → plan → tests → build → simplify → verify → review → retro → explain |

## Phases

Building a page, for every stop: run `node build-page.js <kind> --dir <workdir> --reply ok` from this skill's folder (`<kind>` is questions, plan or explain). It reads and writes `<workdir>/.flow/<kind>.json` and `.html`; no state file is needed. Every page is built from the files in `parts/` (one look, `parts/look.css`, its font inside the page): a left column you read, a right column you act in, and a bottom bar with the page's buttons.

**questions.** Look first: the user's memory, past chats, attached files, connected apps, the web. Ask only what you could not find and what changes the plan: 1 to 12 questions (every open decision in the first round, grouped by topic), 2 to 4 options each. Tell a question as a short real example when there is one (`example`). Each option lists its advantages and disadvantages (`pros`, `cons`, 1 to 3 short lines each), in plain words; mark your pick with a one-line reason. Put each question in a topic `group` (Behavior, Scope, Verification, Cost & limits), never ranked by importance. A message ending " · Unclear: …": note it, fix the page before asking again. Nothing is pre-selected: the user picks every answer, and "your picks" is a valid answer. Every task starts with this interview. Write `questions.json`, build the page, publish it as an artifact. Stop: `🔴 Need you: confirm the read-back and answer the questions page`. An answer marked NOT ANSWERED is asked again.

**plan.** Write `plan.json` by `pages.md`: `type`, the spec (what we solve → today → what I suggest → after → proof, plus `short`, `delivers`, `canBreak`), tickets with `model`; every ticket says how it is verified. Build the page. Then spawn ONE fresh agent as plan critic and fix what it finds. For a design, first spawn agents that act as the user and say how they would use it, and show 2 to 3 options as choices inside the page. Publish. Stop: `🔴 Need you: approve the plan page`. Only an explicit yes from the user counts.

**tests** (code). Failing test first; run it and see it fail before writing the code. Never change a test to make it pass.

**build / work.** Do exactly the approved plan. An idea outside it goes on a "later" list, not into the work. A choice you made alone goes on a "decisions" list with one line of why.

**simplify** (code). Remove what the task did not need, before verify: verify then checks the tidied code once.

**verify.** Run it, do not reason about it. Code: run the tests, the typecheck and the linter and keep the output. A page: open it in a browser from the shell, desktop and phone size, light and dark, click every control, read the console, look at the screenshots yourself. Facts: check each against its source. Numbers: compute them in code. Write down what was verified, how, and what was not.

**review.** Fresh agents that did not see the work, in parallel: one for content and correctness, one who acts as the user and consumes the result cold (for anything visual: desktop screenshots, what is unclear in 10 seconds). Security when it touches input, auth, data or secrets. Sort findings into fix and skip with a reason. Fix, verify again. Up to 4 rounds, then go on: the explain page leads with the open findings. If the last fixes got no second review, say so.

**retro.** Alone. Up to 3 lessons as rules. If the user corrected the same thing twice, propose the change to this skill (the user saves skill changes; you cannot).

**explain.** Write `explain.json` by `pages.md`: summary with real proof and one hand check, the changes in the order a request runs through them, the review (fixed, and left out on purpose), the lesson card with a quiz. Build, publish. Stop: `🔴 Need you: check the explain page`.

## Rules

- Nothing reaches the user before it passed verify and review. The point is zero correction rounds.
- Say plainly what was not verified. Never write "done" for something you did not run.
- Pictures and diagrams over text. Choices are made inside the page, not in chat.
- Stuck after 2 tries at the same thing: stop and ask one short question.
- This is a habit, not a lock. If you notice you skipped a step, say so and go back.
