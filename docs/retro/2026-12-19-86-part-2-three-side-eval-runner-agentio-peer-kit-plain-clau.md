# #86 part 2: three-side eval runner (Agentio, a peer kit, plain Claude) and four hidden-test tasks S/M/L/candy jar

- **Date:** 2026-12-19 · **Type:** feature · **Decision:** [0052-three-way-eval-agentio-a-peer-kit-and-plain-claude-on-four-h](../decisions/0052-three-way-eval-agentio-a-peer-kit-and-plain-claude-on-four-h.md)

## Lessons

1. In a public repo, another project is named only through runtime options, and the facts scan runs at build time, not first at verify.
   What happened: a private project's name and folder path sat in 8 new files and 2 local commits; verify's scan found it, and the commits had to be squashed before any push.
   Predicts: no private-fact finding at verify in later flows · Check: facts-scan findings at verify in the flow stats records.

2. A runner that calls a model treats every non-answer (timeout, crash, unreadable reply) as "ask again or redo later", never as a score.
   What happened: a run killed at its time limit would have stopped the eval for good, and an unreadable judge reply counted as a tie, always against Agentio; review round 1 found both.
   Predicts: review finds no "failure scored as a result" in later eval code · Check: [code-errors] findings on src/evals files in later reviews.

3. A tool that calls a paid service gets a stand-in for that service (named by an environment variable) from its first task, so stop, retry and resume paths are tested end to end for free.
   What happened: the stand-in for claude came only in review round 1; until then the stop-before-next-task line had no test.
   Predicts: later runner flows test their stop paths in the build phase · Check: try-to-break [second-acceptance] findings saying "no test" on runner code.

## For the knowledge map

- Open question now with a tool to answer it: "Does the flow beat a plain prompt on large tasks?" is answered by `src/evals/tri.md` (runs next, after this flow closes).

## Hooks

- flow-guard: 11 blocks · 0 helped / 11 friction / 0 dead end · clearest: an inline-script edit of a locked test was blocked and the same change went through the Edit tool; likewise a bulk rename that touched a locked test, and an out-of-plan edit of a stale legend (moved to LATER.md).
