---
name: ship-pr
description: Use the moment a task is complete and verified, to open its pull request with annotated full-screen screenshots; also for the screenshot method.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Ship a feature — PR + annotated screenshots

**Every finished task merges through a PR** that carries the red and green runs. When a PR is asked
for, open it **against `{{config.branches.develop}}`** with **annotated, full-screen** screenshots.
A flow's own PR is opened by `STATE ship` after the final approval, against `{{config.branches.develop}}`, and merges
when GitHub's required checks are green; add the screenshots to that PR. In Auto mode list every parked point the
agent decided in the PR body. The production branch is reached only by the release PR, a hotfix included.

## Preconditions
- The project's merge check is green on the pushed SHA, log attached.
- Delivery is recorded in the task's record.

## Steps

### 1. Commit on the feature branch
Conventional Commits (`feat(scope): …`), body = the *why* (see `git`). Stage specific files.
Pre-commit hooks must pass — fix, never `--no-verify`.

### 2. Push
`git push -u origin <branch>`.

### 3. Capture annotated full-screen screenshots
Write a TEMP Playwright spec under `{{config.paths.tests}}` (name it `_screenshots`), run it, then **delete
it** (don't commit). Save PNGs to a gitignored `temp/screenshots/`.
- **Run from the folder the screenshot paths are relative to:** `page.screenshot({path})` resolves
  relative to the working directory.
- **Full screen, not cropped:** `page.setViewportSize({width:1440,height:1024})` +
  `page.screenshot({path})` (viewport, NOT `fullPage`). Add a phone shot (390×844) for any
  layout change.
- **Mark the focus:** before each shot inject an overlay via `page.evaluate` — a red ring
  (`border:3px solid #e11d48`, `pointer-events:none`) over the target's `getBoundingClientRect` and
  a short label above it — then clear it.
- Verify selectors exist in the code before using them. Verify each PNG by opening it before publishing.

### 4. Host the screenshots
Put the PNGs on a side branch so the PR diff stays clean: `git checkout -b pr-assets-<branch>`, copy
into `pr-assets/`, commit (`git add -f`), push, `git checkout <branch>`.

> **The assets branch is a dead end — NEVER open a PR from it, and never merge it.** It exists only
> to give the PNGs a URL. Tell the user it is throwaway and deletable. One PR per feature: the code
> one.

### 5. Open the PR
In a cloud session, open the PR directly — the session has GitHub access. Locally, do NOT extract
tokens from a credential manager; construct the compare link
(`https://github.com/<owner>/<repo>/pull/new/<branch>`) and give it to the user, with
the exact PR body as markdown to paste.

### 6. Screenshots in the PR body
If the repo is private, GitHub can't proxy raw URLs: link each PNG via its blob URL on the assets
branch, tell the user to **drag the PNGs into the description**, and send them the PNGs.

## Done
Report: PR URL + base, what each screenshot shows, the drag-drop note. Temp spec deleted, back on the
feature branch, assets branch noted as deletable after merge.
