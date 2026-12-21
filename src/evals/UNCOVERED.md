# Checklist ids with no case yet

Every checklist id (`[ux-phone]` in the reviewer roles and the guides) is either used by a review case's
`caught_by`, or listed here with the reason it has none. `node src/evals/check.js` fails on an id that is neither. A new case for
an id takes it off this list.

The review.md checklist went with the old flow engine (docs/rebuild-2026-12-21/DECISIONS.md): its ids and their review cases are gone.

Skill `.md` files are editable in every phase of a flow: the retro gate (`evals/gate.js`) measures a retro's edits, and
`node src/evals/check.js --compare` (run by `node run-tests.js`) measures every other edit.

## No case yet: worth one (a planted defect a reviewer could miss)

- `arch-canbreak` — a guide line feeding the plan's canBreak; the plan class covers it through `plan-blast`.
- `arch-contract` — an API change without its contract note: needs a small two-module project.
- `def-scope` — a task with no out-of-scope line; close to `plan-scope`.
- `def-test-cases` — a task with acceptance lines but no test cases.
- `test-degenerate` — the testing guide's degenerate-state line; the page class covers it through `ux-degenerate`.
- `test-red-first` — a test that passed at once; the mechanics enforce red first, so a review case adds little.
- `test-safety-invariant` — a safety rule tested on one example only.
- `ux-copy` — a label that needs a footnote.
- `ux-design` — a screen that differs from its approved design: needs a design to compare with.

## Not a planted-defect check (by design)

- `arch-fit` — "matches the architecture and the guides": too broad for one planted defect; its parts have their own ids.
- `decision-record` — whether a decision was recorded: a process check, not a defect in the diff.
- `def-token-cost` — the token cost of a plan: measured by Level 1's cost line, not by a reviewer.
- `def-value` — the value of a task: the user's call, not a defect.
- `kit-budget` — the always-loaded budget: measured by Level 1's cost line.
- `kit-direction` — a project rule in a shared file: needs two repos side by side.
- `kit-facts` — private facts in shared files: enforced by `node src/scripts/facts-scan.js`.
- `removal-invariant` — a lesson about deleted tests; needs a history, not one diff.
- `res-dated` — a source without its date: style more than a defect.
- `ux-click` — walking by clicking: a method for the walk, not a defect in a page.
