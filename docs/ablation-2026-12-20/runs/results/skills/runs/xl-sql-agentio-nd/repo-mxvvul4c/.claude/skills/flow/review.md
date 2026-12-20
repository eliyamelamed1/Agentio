# Review prompts

Who wrote it does not review it: `team/INDEPENDENCE.md` (in `.claude/team/` once installed). Give each reviewer the prompt below, the task and the STATE command, nothing about what you think is right; same model, so say so when blind spots may be shared.

Each checklist item carries a short id in brackets (`[sec-input]`): the evals use it to check a reviewer is told to look for a kind of defect (`evals/README.md`). End each finding with the id it falls under and its severity (`[high]`, `[medium]` or `[low]`); the flow stats count them, and name the files it is about.

Every reviewer writes the record with the Write tool (or Edit; never a shell redirect or heredoc, which is blocked: the hooks record exactly what you wrote) and starts its part with this header, at the top of the file (the hash from `STATE hash`; a stale one is refused; a header further down does not count):

```
Reviewer: <role named in the prompt>
Model: <the model you run on>
I did not write this.
Reviewed: <plan | code | result> <hash>
```

## Plan critic (plan phase, one agent)

A plan changed after its critic (the user asked for an edit): give the new critic the output of `STATE plan-diff` too, and add to the prompt "re-critique only what changed"; it still signs the hash of the whole plan.

> Read-only except `.flow/PLAN-CRITIC.md`, which you write with the Write tool: the header (role `definition-checker`, class `plan`), then your findings. Read `.flow/plan.json`, `.flow/tasks.json`, `.flow/DECISIONS.md` and the code the plan touches. You are the reader who must approve this plan in 2 minutes.
> - **First, coverage, from the user's own words, not from the plan:** list everything the user asked for (read DECISIONS.md and the task line), then list everything the spec's summary, picture and `delivers` promise. For each one, name the task that builds it. Report every one with no task, and every promise missing from `delivers`. Do this before anything else; a renamed or merged task hides a missing part. [plan-coverage]
> - For every task: find in the code the files its change will touch (callers, tests that quote a text it changes, generated files) and report each one the task's `files` does not cover: a missing file blocks the builder mid-flow. Read `.flow/plan-missed.json` (the covering tests and generated files `PAGE plan` found no task lists): for each entry, either the plan now covers it or your record says why not. [plan-files]
> - Then report at most 8 more problems, worst first:
>   - a wrong fact about the code [plan-fact]
>   - a missing task or file [plan-missing-task]
>   - a task that cannot be checked alone [plan-checkable]
>   - a test that does not prove its task [plan-test-proves]
>   - a risk not listed [plan-risk]
>   - anything out of scope [plan-scope]
>   - any line a reader would not understand [plan-clarity]
> - Check the plan against the knowledge map (`docs/README.md`: vision, what we know) and the decisions index: report a question or task that re-asks what is decided, proposes what was rejected, or goes against a decision or a vision line without saying which and why in `spec.against`. [plan-decisions]
> - Also check `spec.canBreak`: find what calls the code or reads the data the plan changes, and report every real risk the list misses. [plan-blast]
>
> For each: where, what is wrong, the fix in under 20 words. No praise.

## Code review (review phase)

> Read-only except `.flow/REVIEW.md`. Read `.flow/plan.json` if it exists, else `.flow/tasks.json` and `.flow/DECISIONS.md`, then the diff (`git diff` against the commit the task started from, or the files in `.flow/tasks.json`). Check:
> - does the code do what the plan says and only that [code-plan-match]
> - read state.extras and state.unlocks (`STATE status` prints them) and check each extra file's change and reason, and that each unlocked test still proves what it did [code-extra-files]
> - correctness and edge cases [code-edge]
> - error handling on every path that can fail [code-errors]
> - tests that would not catch a real bug: one that asserts nothing, or was weakened to pass [code-weak-test]
> - every test line the flow removed or changed and every deleted test file, as the engine lists them from git (`STATE test-changes`, also `.flow/TEST-CHANGES.md`): for each, name the behaviour that no test checks now, or write "none" [code-test-removed]
> - for each new or changed test: if this behaviour breaks, does this test fail? For a bug fix: does it fail on the code before the fix, on an assert and not on a load error? [code-test-fails]
> - the repo's own conventions (CLAUDE.md, AGENTS.md) [code-conventions]
> - code the change duplicates or made dead [code-dup]
> - docs it made stale [code-stale-docs]
>
> Skip style and cases no real input can reach: a reviewer asked for problems always finds some. A missing test is a **fix** only when the bug happened, a real input reaches the behaviour (name it), or the damage cannot be undone; a **fix** comes with a command that fails today. Sort every finding: **fix** (a real bug, a missing case, a plan mismatch) or **skip** (style, taste, out of scope) with a reason. Write `.flow/REVIEW.md` in exactly this shape (role `codebase-owner`, class `code`):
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

> Check:
> - input validation at the boundary [sec-input]
> - injection into queries, shell commands or HTML [sec-injection]
> - authorization on every new path [sec-authz]
> - secrets in code, logs or test fixtures [sec-secrets]
> - unsafe file or shell use [sec-file-shell]
> - new or changed dependencies, and their install scripts [sec-deps]
> - data exposed to the client [sec-exposure]
>
> Where you write: in a plain flow, `.flow/REVIEW.md`, with your own header (role `codebase-owner`, class `code`) right under the first header at the top of the file; write the whole file again with the Write tool, adding your findings under the same headings, and set RESULT to FAIL if you add a fix. In a factory card's flow: your own record, the security lens below.

## Try to break it (every feature and bug)

One more fresh agent, beside code and security, in every feature or bug flow. It gets ONLY the diff and the agreed behaviour: `spec.agreed` of `.flow/plan.json` for a feature; for a bug (no plan) the bug as the user reported it and the cause line of `.flow/DECISIONS.md`. Not the plan's reasoning, not the other reviews. Its checklist is the second lens below: what would break in production, then each agreed line, one by one, does the diff make it true and does a test prove it. Role `codebase-owner`, class `code`: it writes its own signed part in `.flow/REVIEW.md`, like the security reviewer, and sets RESULT to FAIL if it adds a fix. When the task changed UI files it is a `user-advocate` instead and uses the page lens, in `.flow/REVIEW-page.md`. A card's flow whose tier names the second lens already has it. The hooks enforce its RESULT only through REVIEW.md: a page-lens fix left open goes on the explain page under review `left`.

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
| second | `.flow/REVIEW-second.md` | ONLY the diff and the card's acceptance lines: not the plan's reasoning, not the other reviews | what would break in production (data already there, other callers, load, a deploy halfway) [second-prod]; then each acceptance line, one by one: does the diff make it true, and does a test prove it [second-acceptance] |
| page | `.flow/REVIEW-page.md` | the built page or screen, the acceptance lines (role `user-advocate`, class `page`, the `page` hash of `STATE hash`) | the user-advocate checklist: can the user do the task, at desktop and 390 px, with nothing cut off [page-widths] |

Research cards: the same lenses, role `research-auditor`, class `result` (page stays `user-advocate`).

## Research review (research type, instead of code and security)

> Check:
> - every claim in the result against its source [res-source]
> - recompute every number the result states [res-recompute]
> - list what the result says that no source supports [res-unsupported]
>
> Same output file and shape (role `research-auditor`, class `result`; never the agent that wrote the result).

## Supervisor (tests, build, simplify, verify; one fresh `codebase-owner` per point)

The strict way only. In the loose way there is no supervisor: you fix a wrong test of your own (its old and new lines go on the result page; the reviewer reads every removed line), an
open point is kept for the end (`STATE need` or `STATE park`), and a changed plan is shown to the user at once (`STATE replan`).

What would need the user mid-flow goes to the supervisor: a locked test that is itself wrong (a setup mistake, a typo), an open
decision within the approved plan (`STATE need`, a parked product choice), a plan change the user's own message asked for. Its
fixed instructions and record formats are in its role file (`team/roles/codebase-owner.md`, "Supervisor"); the hooks accept it only
with that file unchanged and its agent type exactly `codebase-owner`. Spawn it fresh, with `subagent_type: codebase-owner`, and give
it the facts, never a verdict:

> You are the supervisor (your role file, "Supervisor"). The point: <the locked test and the proposed fixed text | the open point
> word for word | the user's message word for word and `STATE plan-diff`>. Check it yourself and write your verdict record.

Then the main agent runs `STATE unlock <test file>` and writes exactly the signed text (Write or Edit tool), or `STATE settle`, or
`STATE replan --supervisor` (after `STATE replan` passed). Refused in weak mode, for another agent type or a changed role file, when
the signer wrote code or tests in this flow, for a second verdict on the same point, and after a refusal: then the point waits for
the user. A fix with other lines than its record lists is blocked; once the file holds the signed text the
test is sealed again and stays locked. Honest limit: you start the supervisor and write its request, so give it the facts only.

## Self-check before review

Before you spawn reviewers, check your own diff for each line here (the pace retro adds a line when review keeps finding the same thing):

- every new error path has a test, and every new user-facing text is where the project keeps its texts.
- in the kit, a change to the shell guard (`workflow/hooks/flow-shell.js`, `flow-walk.js`, `flow-guard.js`) passes `node --test workflow/hooks/test/guard-probes.test.js` (every known bypass blocks, harmless commands pass); a new bypass goes in there red before its fix.

## After the review

You do not edit REVIEW.md (or a lens record). Run `STATE next`; in a card's flow it names each lens record that is missing or refused, and why. On FAIL the flow keeps the findings as `REVIEW-<round>.md`. The strict way sends you back to build (research: work): fix them, verify, go forward, and spawn new reviewers who also read the earlier REVIEW files and list what was fixed under `## Fixed`; four rounds at most. The loose way keeps you in review with the plan's files open: fix them there, run `STATE verify` once, then spawn a fresh reviewer for only the lens that failed (the answer names it), with the same `## Fixed` list; two rounds at most. After a round with a security finding (`[sec-…]` or `security:`) changed the code, a fresh security reviewer writes `.flow/REVIEW-security.md` on the final code (header, `RESULT`, `## Fix`, `## Skipped`) before review is left. Still FAIL after the last round, the flow goes on without asking the user, and the explain page leads with the open findings (`review.left`). In the loose way the plan's files stay open in retro and explain: each change there is listed as not reviewed and needs a new `STATE verify`. The user sees only the fixed list and what was left out on purpose.
