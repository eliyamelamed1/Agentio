# The board: how the agent takes and moves tasks

Read at the start of every board task (the flow skill and `docs/README.md` point here). One task is one GitHub issue; its column on the project board is the label of the same name. Set the label and the board Action (`.github/workflows/board.yml`) moves the card and takes the old column label off, so the issue always carries one. Decision 0036.

## Columns

Todo → Task enrichment → Approved (task) → In progress → Approved (Result) → Staging → Production

| Column | Who acts | What happens | Leaves when |
|---|---|---|---|
| **Todo** | agent | Takes the issue, sets the label `Task enrichment`. | at once |
| **Task enrichment** | agent + owner | Interview, then the enriched plan (below). | the plan comment is written: label `Approved (task)` |
| **Approved (task)** | agent | Waits in board order. A free agent takes the next one from the top (`start --issue N`): no interview stop; the agent decides from `docs/README.md` and the issue, writes each choice and its why under `## Choices` in `.flow/DECISIONS.md`, and the pull request lists them. | taken: label `In progress` |
| **In progress** | agent alone | Builds it to the end as stacked pull requests (below). | every pull request is green and merged into `develop`: label `Staging`; the issue closes. A Plan card whose result is built but not merged yet: label `Approved (Result)` |
| **Approved (Result)** | owner | Only what is not merged yet: the result is checked before the merge. | merged into `develop`: `Staging` |
| **Staging**, **Production** | release | Staging: everything merged into `develop`. Production: released to `main`. | released |

**Mode.** A Plan card uses Approved (task) and Approved (Result) as above. An Auto card goes In progress → Staging: it skips both Approved columns (plan and result), because the agent approves its own plan after a fresh critic and ships to `develop` when verify is green and the review passed.

## Task enrichment

1. **Read first:** the issue body and every comment (they bind), `docs/README.md`, the decisions index, the code the task touches. Never ask what is decided there.
2. **Interview the owner** until nothing is left open: each question has 2 to 4 options, each option its pros and cons, and the agent's pick with one line of why. A fact the agent can look up is never a question.
3. **Visual change:** before the plan, show the owner a before/after page (below) and wait for the pick.
4. **Enriched plan**, one issue comment headed `Enriched plan`, behaviour first (issue 125): what the owner gets ("When X → Y", what they see, what they no longer do), then why, then short: the files, acceptance, an estimate in minutes and changed lines. Over 60 minutes or 400 lines: split it into stacked pull requests and say where each one ends.
5. Set the label `Approved (task)`.

## Auto pickup

Approved cards start by themselves, at most 6 at once. A scheduled task on the owner's claude.ai account ("Board pickup", every 30 minutes, a fresh cloud session of this repo on `develop`) runs `node src/scripts/board/pickup.js` and opens one cloud session per card it lists under `start`, with that card's prompt (`STATE start … --issue N`). A card starts only in `Approved (task)`, by a trusted author, with a `mode:` label (the flow writes it from the owner's own pick), unclaimed and without the label `On hold`; the oldest first; the rest wait for a free place. Its ID is recorded in the pull request that added it. Stop it: disable the scheduled task, or label a card `On hold`.

## Flow state and the claim

- **Open the flow on the issue:** `STATE start <type> "<task>" --issue <n>`. A flow started with no `--issue` opens its own issue (Task enrichment column).
- **Flow state:** the flow keeps one issue comment, `Flow state`, edited in place at every step, task, answer, approval and stop, and at least hourly while it runs: step, branch, pull request, tasks, the owner's answers and mode, approvals with their times. It also sets the column label of the step; after the merge the board Action moves the card as before. Only the flow's own account writes it, only to a repo that account can push to, with secrets and emails left out; `"flow": { "issueMirror": false }` in agentio.config.json turns it off.
- **Continue from the issue:** a new agent reads `Enriched plan` and `Flow state` first, then starts a new flow with `--issue <n>`: the old Flow state is kept in `.flow/RESUME.md` (do not redo done tasks) and the same comment is reset to the new flow.
- **Claim:** building starts → `Claimed by <session>` in Flow state and the issue assigned. Never take an issue another session claimed: the flow refuses it until its Flow state has had no change for 3 hours. Finish or stop releases it; tasks waiting in Approved (task) are never claimed.
- **Drift:** `.github/workflows/board-drift.yml` fails hourly when a running issue's column disagrees with its Flow state.
- **The board page:** GitHub Pages, read live from the issues, their labels and Flow state.

## Visual changes: shown first

Every visual change is shown to the owner **before** it is built: one page, published as an artifact, with the screen as it is now (before) and several directions (after, at least two), each on a phone and on a desktop. The owner picks one; only that one is built. The method: the `design-workflow` guide.

## In progress

- **Start:** the flow sets the label `In progress` and claims the issue (above); branch from the latest `develop`.
- **Alone to the end.** A product question mid-work is decided from `docs/README.md` (vision, decisions) and written in the pull request with its why; the owner is not asked.
- **Stacked pull requests**, each small: the first into `develop`, each next one on the one before. The body says what changed, the choices made, and `Closes #<issue>` on the last one.
- **Release:** `develop` is where work lands, `main` is what is released. One pull request from `develop` to `main` stays open (`.github/workflows/release.yml`), listing the pull requests since the last release; the owner merges it.
- **Never** push to `main` or `develop`, force-push or skip a check; GitHub's required checks are the gate (0027).
- **Green:** a green pull request merges by the auto-merge Action (`.github/workflows/auto-merge.yml`, decision 0027 as amended): `STATE ship` adds the `auto-merge` label when the base branch has required checks (branch protection or a ruleset), and the Action merges a labeled pull request once GitHub reports it clean, from any session and also when it was already green; after the merge it starts board, board-pages, release and ci. Bottom of the stack first: a stacked part gets auto-merge only after the part below merged (`STATE ship --part N` again); the release pull request is the owner's merge. Kit changes merge too, `.claude/` included; only the guards of the guards wait for the owner (`flow-owner.js`: CI and secret files, `install.js`, `src/scripts/board/`, the list itself, the guard rules for secrets, force pushes and pushes to main, with the guard files they need), and the body lists every kit file the merge touches (issue 139). A red one is fixed, never merged. The last merge closes the issue.
