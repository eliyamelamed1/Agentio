SECOND FEATURE: same page types, new content. Task: "Measure every kit version" (evaluation). Why: #35 compared the flow with a plain prompt once (36× the tokens, better on 1 of 5 tasks); nobody can say if the next version is better or worse, or which step is slow.

=== INTERVIEW page ===
Stage: Questions (now) → Plan → Build → Result. I need from you: 4 quick decisions, then check what I understood.
Same interaction as the lock-account interview (one question at a time, click → next, Back, "1 of 4", recommended first, "Not sure? Use the recommended one").
Q1 (most important): When should the full comparison run? Hint: last week a release went out and nobody knew if it was faster or slower than the one before.
  - On every release, develop → main (recommended): one number per version, the cost lands once per release. / Fewer data points.
  - On every merged PR: catches a bad change at once. / About 10× the tokens; most PRs change nothing measurable.
Q2: Compare the new version against what?
  - Production + a plain prompt each time; older versions from their saved numbers (recommended): cheap, and the history grows by itself. / Old numbers were measured with the model of their day.
  - Re-run every old version each time: fair, same model for all. / Cost grows with each release.
Q3: Model and effort per step?
  - Keep the kit's own choice per step and record it; once a month try one cheaper model per step (recommended): shows where a cheaper model is enough. / The monthly try costs extra.
  - The same model and effort for every step: clean comparison. / Doesn't tell you where to save.
Q4 (hard to undo: new data is kept): Measure how you read the pages (time on page, which parts you opened, the "unclear" box)?
  - Yes, kept only on this machine (recommended): shows which part of a page nobody reads. / Another small log file.
  - No: nothing new is kept. / We keep guessing which design works.
Final "Check before I start": What I'll build (from answers): "Every release: new kit vs production vs plain prompt on 5 fixed tasks", "Each version's numbers are saved and compared with all older ones", "Per step: time, tokens, model, effort", "How pages are read, kept locally". Not doing: running on every PR, sending anything outside, comparing with other AI tools. Answers with Change links, folded "Tell me", button "Copy answer and start".

=== PLAN page ===
Stage: Questions ✓ → Plan (now) → Build → Result. I need from you: approve or tell me what to change; nothing is built until you approve.
Headline: On every release I'll run 5 fixed tasks three ways (the new kit, the production kit, a plain prompt) and save one comparison table.
FOCUS HERE — the price: each release run costs about 2 hours and many tokens (the flow side alone was 36× a plain prompt); 5 tasks give a hint, not proof: a small difference reads as "same".
What changes:
- 5 fixed tasks (the ones from #35) run on: new kit, production kit, plain prompt (no skills, no hooks, like a normal chat)
- Each run records per step: time, tokens, model, effort; a blind judge scores quality; hidden tests and checks run on each result
- Every version's table is saved in the repo and compared with all older ones; the release PR shows it
- Pages log locally: time open, parts opened, "unclear" text
Not doing: every PR, sending data outside, other AI tools.
Could break: the release PR workflow gets a new step (if it fails the release PR still opens, marked "not measured"); the flow's stats format is read by the report, its tests cover the format.
Time: 4 tickets; T4 can run in parallel with T1–T3.
SPEC (when → then):
- When a release PR develop → main opens → the comparison runs and its table is posted on the PR
- When a version is released → its numbers are saved and kept for later comparisons
- When the new kit is worse than production on quality or hidden tests → the PR says "worse" and names the tasks
- When a page is open → time and opened parts are written on this machine only, never sent
(Proof: unit tests for the table maths and the saved format; a dry run with fake runs; one real run on 2 tasks before the first release.)
TICKETS:
- T1 Record each run per step: time, tokens, model, effort · S · Sonnet · files: src/evals/history.js, src/workflow/hooks/flow-stats.js, src/evals/test/history.test.js · test: a run with 3 steps → 3 rows, each with model and effort
- T2 Release comparison: new vs production vs plain prompt · M · needs T1 · Opus · files: src/evals/release.js, src/evals/compare.js, .github/workflows/release.yml, src/evals/test/release.test.js · test: new kit lower on 3 of 5 → table says "worse", names the 3 tasks
- T3 Report: all older versions, slowest step marked · S · needs T2 · Sonnet · files: src/evals/report.js, src/evals/test/report.test.js · test: 3 saved versions → one row each, slowest step highlighted
- T4 Page reading log (local only) · S · Sonnet · files: src/workflow/pages/**, src/evals/reading.js, src/evals/test/reading.test.js · test: page open 40 s, 2 parts opened → local log has both, no network call
Actions: "Approve and start" / "Change the plan".

=== ADDED (owner): adapt https://claude.dev/blog/automating-eval-design-and-hillclimbing/ ===
Interview Q5 (optional, if it fits): Should the kit also improve itself from these numbers (hillclimbing)? Options: "Suggest only, in the release report (recommended): you decide" / "Run it on demand, one change per round, kept only if train and test both improve". Plan: add one "What changes" line "Eval quality checks: headroom, noise, stable grader" and a ticket T5 "Hillclimb suggestions: train/test split, keep a change only if both improve" (M, Opus, files src/evals/hillclimb.js, test: a patch that raises train but not test → reverted).
