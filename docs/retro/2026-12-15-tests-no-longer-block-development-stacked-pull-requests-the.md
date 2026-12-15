# Tests no longer block development; stacked pull requests; the knowledge map

- **Date:** 2026-12-15 · **Type:** session · **Decision:** [0029-a-test-is-written-for-what-happened-the-reviewer-reads-every-removed-test-line](../decisions/0029-a-test-is-written-for-what-happened-the-reviewer-reads-every-removed-test-line.md)

## Lessons

- A local gate runs only the task's own tests; GitHub runs everything and is the gate. Full local runs were 28.5% of working time and on 14 Dec none finished inside 569 s (0026).
- A rule an agent can meet by form (assert counts, new-file rule, line caps, reply format) produces form, not safety: drop it; keep blocks only where damage cannot be undone (0028, 0029).
- A reviewer told to find problems always finds some; ask it what each removed test line leaves unchecked instead (0029).
- Interview the owner first with options, pros and cons and a pick; then work alone to the end and write product choices in the pull request.
- Work in small stacked pull requests; merge bottom-up when green; retarget the next one to main after each merge (0027).
- Show every visual change to the owner (before/after, phone and desktop, as a page) before building it.
- Facts in repo files must not name the owner: the facts scan fails CI (board.yml used the owner's name; fixed with github.repository_owner).

## What happened

Pull requests 45 to 62 on 15 Dec: flaky send test and its race; timed-out runs kill their process tree; tests in-process; local gates run the task's own tests behind `flow.localTests: "own"`; `STATE ship` with auto-merge; a board Action; slow test files; new test rules (`noTest`, removed test lines to the reviewer); narrowed guessing rules; readable-code formatting; plan waves; the knowledge map; tests moved per top folder. The owner turned on auto-merge, required checks on main and the switch.

## For the knowledge map

- Fact: quick suite 348 s → 115 s, full suite 259 s → 238 s in the cloud (pull requests 47, 51).
- Open: how often a pull request goes red on GitHub after a green local check (count two weeks of checks).

## Follow-ups

- Issue: Show review findings as found / fixed / left numbers on the result page (#63)
- Issue: Split the doc-wording asserts out of team.test.js, guide.test.js and guides.test.js (#64)
