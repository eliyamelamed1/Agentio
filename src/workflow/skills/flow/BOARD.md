# The board: how the agent takes and moves tasks

Read at the start of every board task (the flow skill and `docs/README.md` point here). One task is one GitHub issue; its column on the project board is the label of the same name. Set the label and the board Action (`.github/workflows/board.yml`) moves the card and takes the old column label off, so the issue always carries one. Decision 0036.

## Columns

Todo → Task enrichment → Approved (task) → In progress → Approved (Result) → Staging → Production

| Column | Who acts | What happens | Leaves when |
|---|---|---|---|
| **Todo** | agent | Takes the issue, sets the label `Task enrichment`. | at once |
| **Task enrichment** | agent + owner | Interview, then the enriched plan (below). | the plan comment is written: label `Approved (task)` |
| **Approved (task)** | agent | Waits in board order. A free agent takes the next one from the top. | taken: label `In progress` |
| **In progress** | agent alone | Builds it to the end as stacked pull requests (below). | every pull request is green and merged: label `Approved (Result)`; the issue closes |
| **Approved (Result)** | owner | The result is checked. | released: `Staging` |
| **Staging**, **Production** | release | Where the change runs. | released |

**Mode.** A Plan card uses Approved (task) and Approved (Result) as above. An Auto card goes In progress → Staging: it skips both Approved columns (plan and result), because the agent approves its own plan after a fresh critic and ships to `develop` when verify is green and the review passed.

## Task enrichment

1. **Read first:** the issue body and every comment (they bind), `docs/README.md`, the decisions index, the code the task touches. Never ask what is decided there.
2. **Interview the owner** until nothing is left open: each question has 2 to 4 options, each option its pros and cons, and the agent's pick with one line of why. A fact the agent can look up is never a question.
3. **Visual change:** before the plan, show the owner a before/after page (below) and wait for the pick.
4. **Enriched plan**, one issue comment headed `Enriched plan`: why, what, the files, acceptance, an estimate in minutes and changed lines. Over 60 minutes or 400 lines: split it into stacked pull requests and say where each one ends.
5. Set the label `Approved (task)`.

## Visual changes: shown first

Every visual change is shown to the owner **before** it is built: one page, published as an artifact, with the screen as it is now (before) and several directions (after, at least two), each on a phone and on a desktop. The owner picks one; only that one is built. The method: the `design-workflow` guide.

## In progress

- **Start:** set the label `In progress`, branch from the latest `develop`.
- **Alone to the end.** A product question mid-work is decided from `docs/README.md` (vision, decisions) and written in the pull request with its why; the owner is not asked.
- **Stacked pull requests**, each small: the first into `develop`, each next one on the one before. The body says what changed, the choices made, and `Closes #<issue>` on the last one.
- **Release:** `develop` is where work lands, `main` is what is released. One pull request from `develop` to `main` stays open (`.github/workflows/release.yml`), listing the pull requests since the last release; the owner merges it.
- **Never** push to `main` or `develop`, force-push or skip a check; GitHub's required checks are the gate (0027).
- **Green:** merged bottom of the stack first; a red one is fixed, never merged. The last merge closes the issue.
