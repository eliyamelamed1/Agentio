# Eval design and hillclimbing: what to adopt for the kit's evals

- **Question:** How should the kit's evals be designed, and how can the kit's text be improved against them without fooling ourselves?
- **Date:** 2026-12-16
- **Review by:** 2027-03-16
- **Confidence:** medium
- **Status:** current
- **Supports:** issue 86 (measure every kit version), decisions 0013 and 0038
- **Run:** unknown (model, effort and minutes were not recorded) · steps: one article read and adapted to `src/evals/` · 1 source

## Summary

One article was read and adapted, not copied: "Automating eval design and hillclimbing" (Lance Martin, claude.dev blog,
2026-09-28, `https://claude.dev/blog/automating-eval-design-and-hillclimbing/`). What to adopt: cases from real past work, four
health checks on every run, programmatic graders where possible and a blind judge elsewhere, and an improvement loop that keeps a
change only when held-out cases also rise. It extends decisions 0013 and 0038; the plan that uses it is in issue 86. Medium
confidence: one secondary summary of one source, not yet tried in this repo.

## Findings

Source of F1 to F9: the article above, as summarised in issue 86 ("Adapt: ..."), read 2026-12-16; trust medium (the maker's own blog, read once, through a summary).

- **F1** Cases mirror real use: past flows and real tasks first, then 5 to 10 hand-written ones, then synthesized ones; hard cases a person can justify, plus "should not fire" cases.
- **F2** Four traits of a good eval, checked on every run: a stronger model or more effort scores higher; there is room below 100%; run-to-run variance is low; no task fails on every replicate (a sign of an impossible or ambiguous task).
- **F3** Graders: programmatic where the output can be checked (hidden tests, typecheck, lint); a model judge for open quality, with a rubric of checkable claims (not a 1 to 5 scale), never the model under test, seeing both outputs in random order.
- **F4** Before a grader is trusted, the owner reads a few graded transcripts; grade the same output twice to see that verdicts are stable; watch for timeouts, errors and truncated answers; at 95% or more, aim at cost or time, not quality.
- **F5** Output per run: one JSON line and one transcript per case, and a results page with a confidence interval.
- **F6** What may be edited when improving: the kit's cheap text (skills, review prompts, role files, model and effort per step). Text before code; each effect attributable and easy to revert.
- **F7** State the objective first: quality, or cost with quality held. Cost is a strong objective even when quality is saturated.
- **F8** Split cases into train and test; the improver reads train transcripts only. One patch per round, aimed at a root cause; keep it only if train and test both rise; revert if only train rises (overfitting) or either drops. Stuck for 2 to 3 rounds: sort the remaining failures by cause (grader bug, ambiguous task, harness error, noise).
- **F9** Eval noise must be smaller than the smallest gain worth acting on, else more runs or cases; a gain inside the noise is "no change" and is not merged. Failure content is never pasted into prompts, and answers stay out of the agent's reach.
- **F10** Already in the kit: blind runs and the rollback of a rule that lowers a score (0013); the blind judge, random order and hidden tests (0038). New from the article: the train/test split, the room and variance checks, cost as an objective, model and effort per step as something to tune. Source: issue 86 ("Where it fits our decisions") and `docs/decisions/`, 2026-12-16; trust high.

## Conclusion

Issue 86's plan takes these as rules R5 (four health checks), R6 (a gain inside the noise is "no change"), R8 (train/test, keep or
revert) and R10 (real past tasks first, a "should not fire" case). Costly experiments are suggested with a price and started only
by the owner (the owner's answer of 16 Dec).

## Not verified

- The article itself was not re-read for this document: the findings are the summary in issue 86, and its wording may differ from the article's.
- None of the method was run in this repo yet: no measured noise, no train/test result.
- The price in issue 86 (about $45 per release run) comes from the flow-vs-prompt numbers, not from a run of this method.
