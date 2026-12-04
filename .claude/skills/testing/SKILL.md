---
name: testing
description: Use when you write or change code that decides something (rules, calculations, parsing), add a test, fix a bug, or are about to say a change is done.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Testing conventions (zero-regression TDD)

This project: tests live in `{{config.paths.tests}}`. Run everything with `{{config.commands.test}}`,
one file with `{{config.commands.testFile}}`, then typecheck (`{{config.commands.typecheck}}`) and lint
(`{{config.commands.lint}}`).

Every logic change gets a test, written first. The cycle:
1. **Pre-check** — run the full suite; if anything is already red, stop and report before adding
   more surface area.
2. **Test first** — write/extend the failing test covering the edge cases.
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

> Fully-parallel test runners (worker threads / file parallelism) make moving a slow, serial
> end-to-end assertion down to a fast parallel layer not just less brittle but also a real speed
> win — often milliseconds in a parallel pool instead of seconds serially in a browser/process.

## Rules

- Never weaken or delete a failing legacy test to get back to green — it pins real behavior;
  investigate the regression instead.
- A bugfix starts with a test that reproduces the bug and fails, before any fix code is written.
- **Verify a fix with the failing test alone, not the whole suite** while iterating — most test
  runners support running a single file or a name pattern. Re-run the full suite only at the end.
- **Start a feature with its own tests; run only those while building.** Write the test(s) first
  (red), then iterate running just that scope, not the whole suite, until green.
- **Name one authoritative gate** and run it before claiming done: lint, types, the affected unit
  tests. If the end-to-end suite is slow, a common choice is to run it only before a release.
- An affected-tests / impact-selection tool (if the project has one, e.g. an import-graph-based
  selector) is a fast inner loop, never the authoritative gate — it should fail safe by
  over-selecting, and anything it can't confidently explain should escalate to the full suite.
- **Mutation testing** (does a test *notice* if the code is wrong, not just run without error) is
  the deeper layer beneath all of the above (see `mutation-testing`); don't treat coverage
  numbers as a proxy for test quality.

## Verification (pre-flight)

Before claiming a change complete, re-check: the new test was red before the fix and green after;
no existing test was weakened/deleted to get green; the behavior landed at the cheapest layer that
can prove it; e2e (if touched) asserts structure, not a specific data value; and the full
lint+typecheck+test gate is green, not just the one file you iterated on.
