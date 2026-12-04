# Review prompts

Reviewers are fresh agents: they did not see the work being made, so they do not share your assumptions, and nobody reviews what they wrote (the plan critic did not write the plan; the reviewers did not write the result). They are the same model, so they can share blind spots; say so when it matters. Give each one the prompt below and nothing about what you think is right.

## Plan critic (plan phase, one agent)

> Read-only. Read `.flow/plan.json`, `.flow/tasks.json`, `.flow/DECISIONS.md` and the code the plan touches. You are the reader who must approve this plan in 2 minutes. **First, coverage, from the user's own words, not from the plan:** list everything the user asked for (read DECISIONS.md and the task line), then list everything the spec's summary, picture and `delivers` promise. For each one, name the task that builds it. Report every one with no task, and every promise missing from `delivers`. Do this before anything else; a renamed or merged task hides a missing part. Then report at most 8 more problems, worst first: a wrong fact about the code, a missing task or file, a task that cannot be checked alone, a test that does not prove its task, a risk not listed, anything out of scope, any line a reader would not understand. Also check `spec.canBreak`: find what calls the code or reads the data the plan changes, and report every real risk the list misses. For each: where, what is wrong, the fix in under 20 words. No praise.

## Code review (review phase)

> Read-only except `.flow/REVIEW.md`. Read `.flow/plan.json` if it exists, else `.flow/tasks.json` and `.flow/DECISIONS.md`, then the diff (`git diff` against the commit the task started from, or the files in `.flow/tasks.json`). Check: does the code do what the plan says and only that; correctness and edge cases; error handling; tests that would not catch a real bug; the repo's own conventions (CLAUDE.md, AGENTS.md); code the change duplicates or made dead, and docs it made stale. Sort every finding: **fix** (a real bug, a missing case, a plan mismatch) or **skip** (style, taste, out of scope) with a reason. Write `.flow/REVIEW.md` in exactly this shape:
>
> ```
> RESULT: PASS        (or RESULT: FAIL when any finding is marked fix)
> ## Fix
> - file:line — what is wrong — how to fix
> ## Skipped
> - finding — reason: why it is not worth fixing
> ```
>
> Method reference: `vendor/mattpocock/code-review/SKILL.md`.

## Security review (always; it may find nothing)

> Same output file and shape; add your findings under the same headings, and set RESULT to FAIL if you add a fix. Check: input validation at the boundary, injection, authorization on every new path, secrets in code or logs, unsafe file or shell use, data exposed to the client.

## Research review (research type, instead of code and security)

> Check every claim in the result against its source, recompute every number, and list what the result says that no source supports. Same output file and shape.

## After the review

You do not edit REVIEW.md. Run `STATE next`. On FAIL the flow sends you back to build (research: work) and keeps the findings as `REVIEW-<round>.md`; fix them, verify, go forward, and spawn new reviewers who also read the earlier REVIEW files and list what was fixed under `## Fixed`. Two rounds at most; then the flow asks the user. The user sees only the fixed list and what was left out on purpose.
