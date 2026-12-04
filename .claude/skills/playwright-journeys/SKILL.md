---
name: playwright-journeys
description: Use when writing, fixing or running a real-browser journey (Playwright), or when a journey is flaky.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Real-browser journeys

A journey drives a real browser through the real stack. Mocks never count as end-to-end. One folder per
feature, one file per flow, under `{{config.paths.tests}}`.

## Writing one

- **Own person per journey.** Each journey signs in as a new user, so journeys run in parallel and
  never share data. Never depend on another journey having run.
- **Tag it** with its feature so one feature can be run alone with `--grep`.
- **Find things the way a person does:** `getByRole`, `getByLabel`, `getByText` of the copy
  from the consts file. No CSS classes; a test id only when nothing user-visible exists.
- **Assert structure, not sample data.** "At least one result", not a specific item's name (see `testing`).
- **Wait for the thing, not for time.** Auto-waiting expects (`await expect(locator).toBeVisible()`).
  A fixed `waitForTimeout` is a bug.
- **Both sizes:** phone (390) and desktop (1440) for any journey that touches layout.
- **Edge cases belong here too:** double submit, reload mid-flow, two tabs.
- Red first and the real stack apply to every journey (see `testing`).

## When one is flaky

1. Run it 10 times alone (`--repeat-each=10`) and with its neighbours. Alone-flaky is a bad wait;
   only-with-neighbours is shared data.
2. Read the trace, not the log. Fix the cause. Never add a retry, a longer timeout, or `test.skip`.
3. A journey that cannot be made stable goes to whoever owns the task as a blocker, not into the suite red or skipped.

## Cost

Drive the browser through the test runner and read traces and screenshots from disk. Do not load a
live-browser plugin for this: its tool list and page snapshots stay in context for the whole session.
