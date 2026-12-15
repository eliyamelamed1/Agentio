# 0026 Local test runs are the flow's own tests when the owner's switch is on; the full suite is GitHub's

- **Decision:** With `"flow": { "localTests": "own" }` in the project's own config (never inherited from a home; only the owner sets it), every local run of a flow runs only the flow's own tests: the test files its tasks name one by one, plus the test files changed or added since the flow opened.; The full suite runs on GitHub, on the pull request. A push with no flow open runs no test command.; A flow with no test file of its own is "not verified locally": not green, not red, recorded for the result page, and the flow goes on. Without the switch nothing changes.; Hook files have no line cap any more.
- **Why:** Tests must not hold up the work. Full local runs took 28.5% of working time, and on 14 Dec none finished inside the time limit. The line cap on hook files produced very long lines instead of small files.
- **Rejected:** Picking the tests from a map of changed files: it picked 149 of 156 test files, and it cannot see config and data files.
- **Date:** 2026-12-15
