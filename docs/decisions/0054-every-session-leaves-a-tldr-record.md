# 0054 Every session leaves a tl;dr record, checked on each pull request

- **Decision:** The flow writes one record per session (Decision = one-line tl;dr, then every choice in `## Decisions`), with Status and Depth; CI fails a pull request into develop that adds or changes no record (label `no-record` skips).
- **Why:** Agents could not find past fixes from the indexes (a lookup test found a bug fix only by luck of grep); a CI check is the one place every change passes, at no token cost.
- **Rejected:** cdd-starter's full layout (per-project folders, Q&A, frozen logs, four skills that repeat `/flow`); a `done` gate (misses sessions without `/flow`); an Action that writes the record with Claude (API cost per PR).
- **Date:** 2026-12-21
- **Status:** Approved
- **Depth:** src/vendor/orrozen/SOURCE.md

## Decisions

- Status and Depth fields added to records; a test checks a Depth path exists.
- Bug fixes are records too: Decision = the fix, Why = the cause.
- `update-design-log` (orrozen/cdd-starter, MIT) vendored, opt-in.
- CI job `decision-record` in ci.yml; release PRs (develop → main) are not checked.
