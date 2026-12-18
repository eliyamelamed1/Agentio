# Kept run page and log pass the facts scan: no embedded Hebrew UI strings (#149), private facts scrubbed from log (#150)

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** [0050-kept-run-folders-pass-the-repo-s-facts-scan](../decisions/0050-kept-run-folders-pass-the-repo-s-facts-scan.md)

1. A page kept in a public repo is built in its own mode (one language, no live-only scripts); never commit a copy of the live page.
   What happened: the kept result page embedded the Hebrew switch strings, so every Auto run's result.html failed the facts scan (#149).
   Predicts: no kept result.html fails the facts scan · Check: `node src/scripts/facts-scan.js` hits under docs/flow-runs from new runs = 0.

2. What the engine commits by itself is scanned with the repo's own scan at write time, on its final path, and a file that still fails is dropped and flagged, never pushed.
   What happened: a review note naming a private app went into a committed log.jsonl; only secrets were checked (#150).
   Predicts: no private-fact fix by hand in a kept run folder · Check: commits touching docs/flow-runs/*/log.jsonl after the engine wrote it = 0.

3. When a test picks a page's scripts by position, pass new data through an existing script's config instead of adding a script.
   What happened: a new script tag broke 4 tests (parts-interview, parts-plan) that read scripts by index; moved the key into C.langKey.
   Predicts: no golden or script-index churn from a page-script change · Check: tests failing on script index after a page change.

## Hooks
- flow-guard: helped 4 / friction 13 / dead end 0. Helped: install.js mid-flow (would rewrite the live hooks) blocked. Friction: plain `node run-tests.js` blocked 5 times in 15 s (retry with `--only` passed); a new test file in the review fix went into the task's own test file instead.

## For the repo's notes
- A flow's review fix that needs a new test puts it in the task's existing test file: a new file outside the plan is blocked until the owner adds it.
