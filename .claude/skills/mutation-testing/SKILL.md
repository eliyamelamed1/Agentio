---
name: mutation-testing
description: Use when a test suite's strength is in doubt, after writing tests for pure logic, or when asked whether the tests really catch a bug.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Mutation testing

A green test proves nothing if it would also be green on broken code. Mutation testing changes the
code in small ways (a `+` becomes `-`, a `>` becomes `>=`, a condition is negated) and runs the tests.
A mutant that no test kills is a test gap.

## When to run it

- After the red-first tests for **pure logic** pass: scaling, ranking, conversion, parsing. These are
  cheap to mutate and where a wrong operator hides.
- Not for components, routes or journeys. Real-browser journeys prove the wiring; mutating them is slow and noisy.
- Incremental by default: only changed files, so a run stays in minutes. A full run is weekly, by hand.

## How

1. Scope to the files the task changed. Never the whole repo in one run.
2. Use a mutation runner that supports the project's test framework (Stryker's command runner runs
   any). If none runs cleanly, mutate by hand for the one or two rules that matter (flip the operator,
   run the test, see it go red) and say so in the report.
3. Start with type checking off for speed; check every option against the runner's current docs.
4. Read the survivors. Each is either a real gap (write the test, red first, keep it) or an equivalent
   mutant (changes nothing observable; note it and move on). Never lower a threshold to hide a survivor.

## Report

One line per file: mutants, killed, survived, and what you did about each survivor. A score alone is
not a result. Do not make it a merge gate until a baseline run shows what a normal score is.
