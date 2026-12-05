# Review prompts

Who wrote it does not review it: `team/INDEPENDENCE.md` (in `.claude/team/` once installed). Give each reviewer the prompt below, the task and the STATE command, nothing about what you think is right; same model, so say so when blind spots may be shared.

Every reviewer writes the record with the Write tool (or Edit; never a shell redirect or heredoc, which is blocked: the hooks record exactly what you wrote) and starts its part with this header, at the top of the file (the hash from `STATE hash`; a stale one is refused; a header further down does not count):

```
Reviewer: <role named in the prompt>
Model: <the model you run on>
I did not write this.
Reviewed: <plan | code | result> <hash>
```

## Plan critic (plan phase, one agent)

A plan changed after its critic (the user asked for an edit): give the new critic the output of `STATE plan-diff` too, and add to the prompt "re-critique only what changed"; it still signs the hash of the whole plan.

> Read-only except `.flow/PLAN-CRITIC.md`, which you write with the Write tool: the header (role `definition-checker`, class `plan`), then your findings. Read `.flow/plan.json`, `.flow/tasks.json`, `.flow/DECISIONS.md` and the code the plan touches. You are the reader who must approve this plan in 2 minutes. **First, coverage, from the user's own words, not from the plan:** list everything the user asked for (read DECISIONS.md and the task line), then list everything the spec's summary, picture and `delivers` promise. For each one, name the task that builds it. Report every one with no task, and every promise missing from `delivers`. Do this before anything else; a renamed or merged task hides a missing part. Then report at most 8 more problems, worst first: a wrong fact about the code, a missing task or file, a task that cannot be checked alone, a test that does not prove its task, a risk not listed, anything out of scope, any line a reader would not understand. Also check `spec.canBreak`: find what calls the code or reads the data the plan changes, and report every real risk the list misses. For each: where, what is wrong, the fix in under 20 words. No praise.

## Code review (review phase)

> Read-only except `.flow/REVIEW.md`. Read `.flow/plan.json` if it exists, else `.flow/tasks.json` and `.flow/DECISIONS.md`, then the diff (`git diff` against the commit the task started from, or the files in `.flow/tasks.json`). Check: does the code do what the plan says and only that; correctness and edge cases; error handling; tests that would not catch a real bug; the repo's own conventions (CLAUDE.md, AGENTS.md); code the change duplicates or made dead, and docs it made stale. Sort every finding: **fix** (a real bug, a missing case, a plan mismatch) or **skip** (style, taste, out of scope) with a reason. Write `.flow/REVIEW.md` in exactly this shape (role `codebase-owner`, class `code`):
>
> ```
> <the header>
> RESULT: PASS        (or RESULT: FAIL when any finding is marked fix)
> ## Fix
> - file:line — what is wrong — how to fix
> ## Skipped
> - finding — reason: why it is not worth fixing
> ```
>
> Method reference: `vendor/mattpocock/code-review/SKILL.md`.

## Security review (always; it may find nothing)

> Check: input validation at the boundary, injection, authorization on every new path, secrets in code or logs, unsafe file or shell use, dependency changes, data exposed to the client. Where you write: in a plain flow, `.flow/REVIEW.md`, with your own header (role `codebase-owner`, class `code`) right under the first header at the top of the file; write the whole file again with the Write tool, adding your findings under the same headings, and set RESULT to FAIL if you add a fix. In a factory card's flow: your own record, the security lens below.

## Review lenses (a factory card's flow)

The card's risk tier names the lenses (`factory/risk-tiers.md`): low = code; medium = code, security; high = code, security, second; a plan with `"lenses": ["page"]` adds page. **Each lens is its own record, written by its own fresh agent; one agent never signs two lenses, and the builder signs none.** Every lens record has one header, then the lens, then findings, in this shape:

```
<the header>
Lens: <code | security | second | page>
RESULT: PASS        (or RESULT: FAIL when any finding is marked fix)
## Fix
- file:line — what is wrong — how to fix
## Skipped
- finding — reason: why it is not worth fixing
```

With nothing to report, write the line `no findings` under `## Fix`.

| lens | record | the reviewer gets | checklist |
|---|---|---|---|
| code | `.flow/REVIEW.md` | the code review prompt above | the code review checklist above |
| security | `.flow/REVIEW-security.md` | the security prompt above | the security checklist above |
| second | `.flow/REVIEW-second.md` | ONLY the diff and the card's acceptance lines: not the plan's reasoning, not the other reviews | what would break in production (data already there, other callers, load, a deploy halfway); then each acceptance line, one by one: does the diff make it true, and does a test prove it |
| page | `.flow/REVIEW-page.md` | the built page or screen, the acceptance lines (role `user-advocate`, class `page`, the `page` hash of `STATE hash`) | the user-advocate checklist: can the user do the task, at desktop and 390 px, with nothing cut off |

Research cards: the same lenses, role `research-auditor`, class `result` (page stays `user-advocate`).

## Research review (research type, instead of code and security)

> Check every claim in the result against its source, recompute every number, and list what the result says that no source supports. Same output file and shape (role `research-auditor`, class `result`; never the agent that wrote the result).

## After the review

You do not edit REVIEW.md (or a lens record). Run `STATE next`; in a card's flow it names each lens record that is missing or refused, and why. On FAIL the flow sends you back to build (research: work) and keeps the findings as `REVIEW-<round>.md`; fix them, verify, go forward, and spawn new reviewers who also read the earlier REVIEW files and list what was fixed under `## Fixed`. Two rounds at most; then the flow asks the user. The user sees only the fixed list and what was left out on purpose.
