# The board: how the agent takes and moves tasks

Read at the start of every board task (the flow skill and `docs/README.md` point here). One task is one GitHub issue; its column on the project board is the label of the same name. Set the label and the board Action (`.github/workflows/board.yml`) moves the card and takes the old column label off, so the issue always carries one. Decision 0036.

## Columns

Todo → Task enrichment → Approved (task) → In progress → Approved (Result) → Staging → Production

| Column | Who acts | What happens | Leaves when |
|---|---|---|---|
| **Todo** | agent | Takes the issue, sets the label `Task enrichment`. | at once |
| **Task enrichment** | agent + owner | Interview, then the enriched plan (below). | the plan comment is written and the owner approved it (below): label `Approved (task)` |
| **Approved (task)** | agent | Waits in board order. A free agent takes the next one from the top. | taken: label `In progress` |
| **In progress** | agent alone | Builds it to the end as stacked pull requests (below). | every pull request is green and merged into `develop`: label `Staging`; the issue closes. A Plan card whose result is built but not merged yet: label `Approved (Result)` |
| **Approved (Result)** | owner | Only what is not merged yet: the result is checked before the merge. | merged into `develop`: `Staging` |
| **Staging**, **Production** | release | Staging: everything merged into `develop`. Production: released to `main`. | released |

**Mode.** The owner's comment `approved` on the issue is the Auto pick (below); the typed pick in the session still works. A Plan card uses Approved (task) and Approved (Result) as above. An Auto card goes In progress → Staging: it skips both Approved columns (plan and result), because the agent approves its own plan after a fresh critic and ships to `develop` when verify is green and the review passed.

## Task enrichment

1. **Read first:** the issue body and every comment (they bind), `docs/README.md`, the decisions index, the code the task touches. Never ask what is decided there.
2. **Interview the owner** until nothing is left open: each question has 2 to 4 options, each option its pros and cons, and the agent's pick with one line of why. A fact the agent can look up is never a question.
3. **Visual change:** before the plan, show the owner a before/after page (below) and wait for the pick.
4. **Enriched plan**, one issue comment headed `Enriched plan`: why, what, the files, acceptance, an estimate in minutes and changed lines. Over 60 minutes or 400 lines: split it into stacked pull requests and say where each one ends.
5. Tell the owner the task is ready to approve. Set the label `Approved (task)` only after the owner approved it (below), never before.

## The owner's approval: `approved` runs the task alone

- **Approve:** the owner writes one comment on the issue whose whole text is `approved`, by their own hand on GitHub (web or phone). A flow started on that issue (`STATE start <type> "<task>" --issue <n>`) then opens in Auto mode with the interview done: no questions page, no typed line. Its receipt names the comment (`STATE status`), and the owner's answers and the Enriched plan are copied into `.flow/DECISIONS.md`: build that plan.
- **What counts:** the comment is by the repository's owner, made through no app, never edited; the `Interview answers` and `Enriched plan` comments both exist and were written and last edited before it. Edit either after the approval and it must be approved again. The label `Approved (task)`, a drag on the board, a comment Claude wrote for the owner in a cloud session (GitHub marks it as made through an app), or a relayed message do not count. On the owner's own computer GitHub cannot tell an agent's comment from the owner's: the shell blocks it and the receipt names the comment, a tripwire, not a proof (`src/guards/README.md`, Known limits).
- **Anything else** (no such comment, GitHub cannot be read): the flow says why and asks as always: the questions page and the owner's typed pick. Something truly still open on an approved task: ask it (`STATE asked`).
- **On hold:** the label `On hold` means do not run it yet, approved or not (also a task that needs the owner's own words). `STATE start --issue` refuses it. Only the owner takes the label off. To take an approval back, the owner adds `On hold` or deletes the comment.
- **Never yours:** an agent never writes the comment `approved` and never takes `On hold` off; the shell blocks both (`no-bypass`).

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
- **Green:** merged bottom of the stack first; a red one is fixed, never merged. The last merge closes the issue.
