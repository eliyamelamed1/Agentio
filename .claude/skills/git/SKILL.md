---
name: git
description: Use when writing a commit message, naming a branch, opening a pull request, or deciding where to push.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Git conventions

This project: the integration branch is `{{config.branches.develop}}`, the production branch is
`{{config.branches.main}}` (reached only by the release PR from the integration branch; a task's work lands on the integration branch through a PR and GitHub's required checks). Gate: lint (`{{config.commands.lint}}`),
typecheck (`{{config.commands.typecheck}}`), tests (`{{config.commands.test}}`).

## Commits — Conventional Commits

Format: `type(scope): summary` (imperative, lower-case, no trailing period, under ~70 chars).

- **Types:** `feat`, `fix`, `refactor`, `chore`, `style`, `docs`, `test`, `perf`, `build`, `ci`.
- **Scope:** the area of the codebase touched.
- Examples: `feat(auth): add password reset flow`, `fix(api): respect timeout on retry`.
- Body carries the *why*, not a restatement of the diff.
- Don't add a co-author trailer unless the project's own tooling/config explicitly calls for one —
  don't accept a tool's default template suggestion uncritically.

## Before you start (pre-flight — run BEFORE the first edit, not at PR time)

```bash
git fetch origin && git log --oneline HEAD..origin/<integration-branch>
```

- Any output means you are stale. Branch from (or merge) the integration branch before writing
  code — don't discover this after several commits.
- **Never branch off another unmerged feature branch.** Check what your current branch already
  contains. A branch cut from a sibling carries its unmerged commits into your PR and conflicts
  with whatever superseded them upstream.
- **If you discover staleness mid-task:** merge the integration branch in immediately, then
  RE-RUN every baseline you captured before the merge — regression fences, recorded
  geometry/screenshots, anything pinned against "the current tree." A baseline measured pre-merge
  proves nothing about the post-merge tree; treat it as unverified until re-run.
- A merge commit's diff can span the whole repo, so a "staged files only" lint step is not a
  substitute for a full check — run the full lint/typecheck by hand over the resolved tree before
  committing a merge.

## Branches & deploy

- Cut new branches from the repo's designated integration branch, unless told otherwise. If a
  longer-lived stable branch can drift ahead of the integration branch, a branch cut from the
  stable branch will produce a huge, wrong diff when targeted at the integration branch — rebase
  onto the integration branch before opening the PR if that happens.
- Work on the integration branch's descendants; never merge or push directly to the
  production/release branch unless that is explicitly your role — most projects reserve that
  promotion step for a maintainer. The flow is typically: **feature branch → PR to the
  integration branch → (maintainer promotes) integration branch → production branch.**
- Feature branches: `type/short-desc` (`feat/password-reset`, `fix/csv-header-scan`).
- **PRs target the integration branch**, not the production branch, unless told otherwise.
- **A task's work** ships on its own branch: push it, open the PR to `{{config.branches.develop}}` (a config that names no develop branch, or an origin that has none: to the production branch) only when the task says so. Never a raw `gh pr merge` while checks are red. A PR that changes the checks themselves is merged by the owner. The owner alone releases the integration branch to the production branch.
- **A hotfix** takes the same path: a PR to the integration branch, then the normal release PR. Nobody bypasses the
  required checks, admins included; never push to either branch.

## Before committing

- The gate must be green: lint + typecheck + tests, using whichever commands this project defines.
- Stage specific files (avoid a blanket "add everything") so you can see exactly what's about to
  be committed. Only commit when asked.
- Never force-push, and never skip a hook (`--no-verify` or equivalent) — fix the underlying issue
  instead of bypassing the gate.
- **A refused gate stops the step.** Run a gate or test command on its own and act on its status
  (bash: `set -o pipefail`); never pipe it into `tail`, `grep` or `head` and then act with `&&`: the pipe
  reports the last command's status, so a refusal is lost and the next command runs anyway.
- **A session with no local hook** (a cloud container, a fresh clone) does not push protected
  branches at all; it integrates through a pull request.

## Merging a pull request

A PR merges once its required checks are green:

1. Get a green result for the PR's current head commit: the project's local suite record when it
   defines one, otherwise every required CI job `completed` and `success` (a running job is not green).
2. Merge with the head commit pinned (the API's expected-head-SHA field), so a push that lands in
   between refuses the merge instead of merging untested code.
3. If the project runs a post-merge guard in CI, read its result on the merge commit once.

## Verify CI after pushing

If the local pre-push gate is intentionally lighter than the full CI gate (a common pattern: local
= unit tests + one smoke test, CI = the full matrix), **a green push is not a green pipeline**.
Confirm the pipeline result explicitly (via the CI provider's CLI or web UI) before considering the
work done. On failure, read the failing step's log, fix, and push again — treat a red pipeline as
not-done.

## Verification (pre-flight)

Before your first edit: confirm you fetched and compared against the integration branch. Before
committing: confirm the full local gate is green and you staged only intended files. Before
calling the task finished: confirm you checked the actual CI run result, not just the push
succeeding.
