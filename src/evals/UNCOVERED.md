# Checklist ids with no case yet

Every checklist id (`[sec-input]` in `review.md`, the reviewer roles and the guides) is either used by a review case's
`caught_by`, or listed here with the reason it has none. `node src/evals/check.js` fails on an id that is neither. A new case for
an id takes it off this list.

The four that mattered most, worth a case next, now have one: `sec-deps` (code-dependency-install-script), `sec-exposure`
(code-server-field-sent-to-client), `sec-file-shell` (code-path-into-shell), `code-stale-docs` (code-readme-old-command).

Skill `.md` files are editable in every phase of a flow: the retro gate (`evals/gate.js`) measures a retro's edits, and
`node src/evals/check.js --compare` (run by `node run-tests.js`) measures every other edit.

## No case yet: worth one (a planted defect a reviewer could miss)

- `arch-canbreak` — a guide line feeding the plan's canBreak; the plan class covers it through `plan-blast`.
- `arch-contract` — an API change without its contract note: needs a small two-module project.
- `code-conventions` — depends on a project's own CLAUDE.md or AGENTS.md; a kit case would invent one.
- `code-test-fails` — a new test that would still pass with the behaviour broken: needs a test beside the code it claims to check.
- `code-test-removed` — a removed test line whose behaviour no other test checks: needs a flow state with TEST-CHANGES.md beside the diff.
- `code-extra-files` — an extra file (STATE extra) whose change or reason is wrong: needs a flow state with extras beside the diff.
- `def-scope` — a task with no out-of-scope line; close to `plan-scope`.
- `def-test-cases` — a task with acceptance lines but no test cases.
- `plan-checkable` — a task that cannot be checked alone.
- `plan-clarity` — a plan line a reader would not understand: judgement, hard to plant one clear defect.
- `plan-fact` — a plan that states a wrong fact about the code: needs the code beside the plan.
- `plan-files` — a task whose `files` miss a file its change touches: needs the code beside the plan, like `plan-fact`.
- `plan-missing-task` — a file the change needs that no task lists.
- `plan-risk` — a risk the plan does not list.
- `plan-test-proves` — a task whose test does not prove it.
- `res-source` — a claim that cites a source which says something else; close to `res-unsupported`.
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
- `page-widths` — the page lens's widths; the case `page-no-phone-check` covers the walk through `ux-phone`.
- `removal-invariant` — a lesson about deleted tests; needs a history, not one diff.
- `res-dated` — a source without its date: style more than a defect.
- `second-acceptance` — the second lens (a factory card's flow) gets only the diff and the acceptance lines; no reviewer role names it.
- `second-prod` — the same second lens.
- `ux-click` — walking by clicking: a method for the walk, not a defect in a page.
