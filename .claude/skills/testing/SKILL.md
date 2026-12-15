---
name: testing
description: Use when writing or changing code that decides something (rules, calculations, parsing), adding a test, fixing a bug, or about to say a change is done.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Testing conventions (zero-regression TDD)

This project: tests live in `{{config.paths.tests}}`. Run everything with `{{config.commands.test}}`,
one file with `{{config.commands.testFile}}`, then typecheck (`{{config.commands.typecheck}}`) and lint
(`{{config.commands.lint}}`). While building, only the tests the change touches (`commands.testChanged` when set, else the
task's test files); before done, the whole suite.

## When a test is written

- Write a test when one of these is true: the bug happened; a real input reaches the behaviour (name the input); the
  damage cannot be undone (deleted data, a pushed secret, a forged approval).
- Otherwise one line in the pull request: "not tested: X because Y" (in a flow, `"noTest": "<why>"` in place of
  `"tests"`). The reviewer flags a missing one.
- Text that nothing loads needs no test (skills, roles, messages and code are never that).
- A logic test calls the function in the same process; a real process only per entry point and for Windows paths.
- A test fails when the behaviour changes, not when only the structure does. It goes through a real caller's entry
  point; a mock only for what cannot run in a test (the network, a hosted service).
- Shared fixtures are built once per file. A test that is sometimes red is fixed or deleted, never retried.
- A fix edits the test of that behaviour in its own file.

A test that is written, is written first. The cycle:
1. **Pre-check** — run the full suite; if anything is already red, stop and report before adding
   more surface area.
2. **Test first** — write/extend the failing test for the case that is real.
3. **Implement → green** — done only when the whole suite, lint, and typecheck all pass.

## Test location

Pick ONE convention for this project and apply it uniformly:
- **Colocated** — test file sits next to its source file.
- **Dedicated tests folder** — a `_tests/`/`__tests__/` folder per unit or per feature.

Either is fine; inconsistency within one codebase is not. Name test files to mirror the source
file's basename (`parseCsv.util.test.ts` next to/for `parseCsv.util.ts`).

## Layer responsibility — each layer proves ONLY its own concern

Put every behavior at the **cheapest layer that can prove it**, and never re-assert one layer's
concern in another layer. A typical three-layer split:

- **Unit tests — is the computation correct?** Pure logic, algorithms, edge cases, and the
  contract of any data object a higher layer consumes (that it carries the fields the next layer
  needs).
- **Component/integration tests — does the consuming layer render/react faithfully, given a fixed
  input?** Feed it a fixed, known-good payload (a fixture or demo dataset) and assert on the
  resulting behavior/output — never re-assert whether the underlying numbers/values are *right*;
  that's the unit layer's job.
- **End-to-end tests — are the seams wired, and do environment-only concerns hold?** Real
  process-to-process round trips, file I/O, real-layout/rendering geometry that a fast layer can't
  fake. Everything else should run against a fixture/demo payload, not a full live round-trip.

**E2E asserts stable structural invariants, never domain-specific values.** A smoke test should
prove "the flow produces ≥1 of the expected result," not assert a specific data-catalog value or
identifier by name — coupling e2e assertions to specific sample-data content is a real source of
brittle, unrelated breakage when that sample data is renamed or regenerated. If an e2e test is
filtering by a specific business-data name, move that assertion down to the layer that owns the
value and leave e2e a structural selector (first-match / "has at least one").

**The seam that keeps domain assertions out of e2e:** (1) a unit/contract test proving the
producing layer emits the field/marker the consumer needs, (2) a fixture-validation test proving
the demo/fixture payload matches the real schema, (3) one real round-trip smoke test. Together
these close the gap without any e2e test re-checking domain values.

## Rules

- Never weaken or delete a failing legacy test to get back to green — it pins real behavior;
  investigate the regression instead.
- A bugfix starts with a test that reproduces the bug and fails, before any fix code is written.
- **While iterating, run the failing test alone**, not the whole suite; the full suite at the end.
- **Name one authoritative gate** and run it before claiming done: lint, types, the affected unit
  tests. If the end-to-end suite is slow, a common choice is to run it only before a release.
- An affected-tests / impact-selection tool (if the project has one, e.g. an import-graph-based
  selector) is a fast inner loop, never the authoritative gate — it should fail safe by
  over-selecting, and anything it can't confidently explain should escalate to the full suite.
- **Mutation testing** (does a test *notice* if the code is wrong, not just run without error) is
  the deeper layer beneath all of the above (see `mutation-testing`); don't treat coverage
  numbers as a proxy for test quality.

## Before the build: find what the task missed

Before the first line of code, add a test for each thing the task missed that a real input reaches: an edge case, concurrency (double
tap, two tabs, two users), bad input. Each "done when" line gets its test, or "not tested: X because Y". Run every test red
(paste the failing line): it must fail for the missing behaviour, not a typo. A test that passes at once proves nothing [test-red-first].
Replace a duplicate test, never layer one on top. A test that contradicts a decision of the user is a bug in the test: fix
it and say so.

## Lessons that hold in every project

- **Interaction tests click, then assert the aftermath:** no full reload, one loader, header present, scroll and focus
  where the spec says. A test that loads each page by URL cannot see transitions.
- **Always test the degenerate state:** nothing selected, nothing changed, one item, zero matches, the user's own content.
  [test-degenerate]
- **Thin data, not only the rich fixture:** any minimum count, cap or "hide below N" gets an invariant test over 0-, 1-
  and 2-item data ("data exists, so at least one item shows"). [test-thin-data]
- **A redesign ports guarantees, not only screens:** before deleting a test, write down what it guaranteed and pin it again.
- **Fixtures can disagree with fixed lists:** seed data that is absent from any hard-coded option list.
- **Tests come from the task and the user's decisions, never from the code as it is today.**
- **A safety rule is an invariant over every fixture and every entry path,** not one example. [test-safety-invariant]
- **A fix is tested through every real entry path** that reaches the state, not only its function.
- **Two paths that must agree get one test that compares them.**

## After the merge and before a release

| When | What |
|---|---|
| After every merge to the integration branch | The scripted check (`commands.smoke` in the config), if configured, against the merged commit: first confirm the test site serves that commit. Exit 0 green, 1 red, 2 not checked (the site never became healthy or never served the commit: a blocker). |
| After a merge that changes a screen | A walk of the changed flows by the `user-advocate` agent, on the test site if configured |
| Before each release | A full walk; every screen against its design, accessibility, speed, a sweep for each bug class found since |
| Every escaped bug | `bug-learning`: a regression test named after it, and the mechanism that ends its class |

- **Merge freeze:** while the check after a merge is red, nothing else merges. Name the merge that counts as the fix; lift
  the freeze when the check is green.
- A red check is reported with its id, page, viewport, message and screenshot. The same failure as the last run says
  "still red since <time>" and is not filed again. Whoever runs the check never fixes in the same step.
- A flaky test is fixed at its cause or quarantined with a task, never re-run until it passes.
- A test builds its own inputs: never a live branch or remote ref (`origin/main`, `HEAD~1`, a sha of the repo itself).
- A finding that happened (a verify red, a bug in use, a flaky test) is a lesson: it gets a check at the earliest stage
  that can hold it. A lesson is not done until a check enforces it. A finding nobody hit becomes a test only under the
  three "when" rules above.
- Green runs stay quiet. Raw logs never reach the user.

## Verification (pre-flight)

Before claiming done: the new test was red before the fix and green after; no test was weakened to get green; the
full gate is green, not only the file you iterated on.
