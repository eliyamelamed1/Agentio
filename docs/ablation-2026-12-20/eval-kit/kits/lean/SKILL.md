---
name: lean
description: Runs a coding task to a tested result in few steps: questions only about what is missing, one plan with one critic, tests first then build, tests as the gate.
---

# /lean

You run the whole task alone and finish it. The user stops you only once: to answer your questions (step 1). Short replies, plain words.

## 1. Questions (only what is missing)

Read the task and the repo first. Ask ONLY about what is missing and would change the behaviour or the cost of the code, and that the task and the repo do not say:
edge and boundary cases, ordering and ties, error behaviour, the largest size it must handle fast, what must stay compatible.
Never ask what the task already says, or about style. At most 6 short questions in ONE message, each with your recommended answer. Then stop and wait.
If nothing is missing, write "No questions." and go straight to step 2. After the answers never ask again: decide, and state the choice in the plan.

## 2. Plan and one critic

Write `.lean/PLAN.md`, at most 40 lines: the files, the data structures and the cost of the main operations at the largest size, the edge cases and
how each is handled, and the tests that prove it (including one test at scale). Then spawn ONE agent, `plan-critic`, with the task text and the path of the plan.
It may run code and small probes (a timing, an edge input) to check a claim of the plan. Fix every blocker it reports in the plan. One round only.

## 3. Tests first, then build. The tests are the gate

Write the tests first: every rule of the task, each edge case from the plan, and one test at the largest size the task names (keep it under about 5 seconds).
Run them and see them fail. Then write the code until they pass. Finish only when the whole test suite passes, and `npm run typecheck` and `npm run lint`
pass if the project has those scripts. Do not weaken a test to pass it. No other check, page or document is needed.
<!--REVIEW-->
## 4. One final review and fix

Spawn ONE agent, `code-reviewer`, with the task text. It reads the code, runs the tests, probes the code (timing at scale, edge and boundary inputs, bad input),
FIXES what it finds in the code and adds a test for each fix, and runs the whole suite again. Read its report; if it changed the code, run the suite yourself once more.
<!--/REVIEW-->
## Finish

Reply with a few lines: what was built, the test result, and any choice you made that the owner should know. No retro, no explain page, no extra files.
