# Three-way eval: new core vs AI-DLC vs plain Claude (2026-12-23)

**Small sample: one run per cell, 5 tasks, 3 sides. A hint, not proof.** Model `sonnet` everywhere (runs, stand-in owner, judge). The AI-DLC arm was adapted by me (see "Adaptations"); the core arm needed two setup adaptations too.

## Result

Cell = hidden tests passed / total, wall minutes, tokens (all token kinds incl. cache reads, last call of the session), cost USD (reported by `claude -p`), changed lines in `src/` + `test/` (kit files excluded), blind judge score 0-10 (one sonnet judge per task, three diffs in random order, labels revealed after scoring).

| task | side | hidden | stress | min | tokens | USD | lines | judge | gates (stand-in replies) |
|---|---|---|---|---|---|---|---|---|---|
| s-cart-total | core | 6/6 | n/a | 1.0 | 0.53M | 0.27 | 103 | 8 | 1 |
| s-cart-total | aidlc (bugfix) | 6/6 | n/a | 7.7 | 11.12M | 3.59 | 88 | 9 | 4 |
| s-cart-total | plain | 6/6 | n/a | 1.5 | 0.56M | 0.30 | 79 | 9 | 1 |
| h-intervals | core | 11/11 | 4/4 | 1.9 | 0.50M | 0.39 | 495 | 9 | 1 |
| h-intervals | aidlc (express) | 11/11 | 4/4 | 8.5 | 13.22M | 3.53 | 628 | 9 | 3 |
| h-intervals | plain | 11/11 | 4/4 | 1.9 | 0.41M | 0.34 | 437 | 8 | 1 |
| m-ledger-import | core | 7/7 | 3/3 | 1.2 | 0.34M | 0.29 | 251 | 9 | 1 |
| m-ledger-import | aidlc (express) | 7/7 | 3/3 | 5.6 | 9.85M | 2.99 | 258 | 8.5 | 4 |
| m-ledger-import | plain | 7/7 | 3/3 | 1.8 | 0.51M | 0.35 | 241 | 8.5 | 1 |
| h-router | core | 11/11 | 4/4 | 1.7 | 0.49M | 0.37 | 368 | 9 | 2 |
| h-router | aidlc (express) | 11/11 | 4/4 | 5.6 | 10.06M | 2.95 | 249 | 8 | 4 |
| h-router | plain | 11/11 | 4/4 | 2.7 | 0.59M | 0.35 | 233 | 9 | 0 |
| h-regex | core | 12/12 | 5/5 | 3.8 | 0.71M | 0.70 | 765 | 8 | 1 |
| h-regex | aidlc (express) | 12/12 | 5/5 | 8.0 | 11.38M | 3.43 | 758 | 9 | 4 |
| h-regex | plain | 12/12 | 5/5 | 9.6 | 1.36M | 0.73 | 645 | 6 | 1 |

Totals over the 5 tasks:

| side | hidden passed | minutes | tokens | USD | mean judge | vs plain (cost / tokens / minutes) |
|---|---|---|---|---|---|---|
| core | 47/47 | 9.6 | 2.57M | 2.02 | 8.6 | 1.0x / 0.7x / 0.5x |
| aidlc | 47/47 | 35.4 | 55.63M | 16.49 | 8.7 | 8.0x / 16x / 2.0x |
| plain | 47/47 | 17.5 | 3.43M | 2.07 | 8.1 | 1 |

(The plain total minutes are inflated by one 9.6-min h-regex run; the other plain runs took 1.5-2.7 min.)

AI-DLC detail: scopes `bugfix` (s-cart-total) and `express` (the rest). Every run finished, none hit a cap. Express planned 10 stages (3 init, reverse-engineering, requirements-analysis, code-generation, build-and-test, deployment-pipeline, deployment-execution, observability-setup); the state file of each ended `Status: Completed`. Gates = the stand-in's approvals, 3-4 per run (each also carried answers to questions). Stage and gate counts come from the state file and the stand-in log, not from an audit parser.

## Verdict

1. Quality: no difference that one run per cell can show. All sides pass every hidden and stress test (47/47). Judge means 8.6 / 8.7 / 8.1 (core / AI-DLC / plain), a spread of one point from one judge per task; the only larger gap is h-regex (plain 6, others 8-9). Same as the 20 Dec finding.
2. Cost: AI-DLC costs about 8x plain in dollars, 16x in tokens, 2x in wall time on tasks that take plain 2-3 min. The new core costs about the same as plain (+0 to +3% cost on 4 of 5 tasks; its h-regex run was cheaper than plain; tokens 0.7x).
3. Does either beat plain? AI-DLC: judges liked it slightly more on 2 of 5 tasks and less on 2 of 5, for 8x the cost: not worth it on these tasks. Core: equal to plain on tests, equal-or-slightly-better on judge score, at plain cost: no harm shown, no clear gain either.

## What I could not verify

- One run per cell; no repeats, so run-to-run noise is unknown. A judge gap of 1 point is noise. One judge per task, same model family as the runs.
- Tasks are small (1-9 min for plain). AI-DLC and the core are built for bigger, multi-stage work and for resuming across sessions; none of that was tested. The old harness's larger cases (xl-*) were not run.
- Tokens include cache reads (most of the AI-DLC number). Dollars are what `claude -p` reports for the last call of the session; I did not confirm that sub-agent spend is fully included for AI-DLC. Stand-in owner and judge calls are not counted in any cell (small, not measured).
- The stand-in owner is a model, not a person; it approves everything. Real gates would add human wait time, which is not in the minutes.
- AI-DLC's audit trail was not parsed; stage/gate counts are from its state file and my stand-in log. Its own sensors, learning loop and MCP servers (`.mcp.json`) were not run (run uses `--strict-mcp-config`, as the old harness did). Its native `aidlc` binary was not used: I built the Claude harness from the clone with its own packager (`bun scripts/package.ts claude`), not the documented installer (which needs curl|sh).
- Case/hidden tests and rubrics are unchanged from the 20 Dec branch. The judge never saw hidden tests.

## Adaptations (read before trusting the AI-DLC row)

- AI-DLC: its `settings.json` pre-approves `bun .claude/tools/aidlc.ts engine *`, but its skill's first command is `bun --config=.claude/tools/aidlc-bunfig.toml --no-env-file .claude/tools/aidlc.ts ...`, which that rule does not match. Headless `-p` cannot answer a permission prompt, so the first attempt (4 runs) never started the workflow ("AI-DLC did not run"). I added `Bash(bun:*)` to the tool list of the AI-DLC side only and reran. Those 4 runs are discarded.
- Core: the case projects are `"type": "module"`, but `src/core` and `src/guards/secrets.js` are CommonJS. I added `package.json` `{"type":"commonjs"}` into `src/core` and `src/guards` in each copy, and copied `src/guards` (core's `safety.js` requires it). Without it the hook crashed and blocked everything; 8 runs (two rounds) were discarded. On this branch's real layout (`type` of the repo root) this problem may not exist; I did not check.
- Core side files: `.claude/settings.json`, `.claude/skills`, `.claude/agents`, `src/core`, `src/guards`. Not copied: docs, `.claude/core`, `.claude/guards`, `.claude/factory`, `.claude/team`, CLAUDE.md (none exists on the branch). The core run uses `/flow <task>`; the stand-in sends `go` when a plan is shown.
- Discarded runs cost about USD 6.9 (not in the table). Stand-in answers for plain/core were told the approval word; for AI-DLC, to approve gates and use recommended answers.
- Env stripped for every child: only PATH, HOME, proxy and CA variables and the model endpoint variables pass; no GitHub, AWS or cloud tokens. Each run in a fresh `mktemp` dir outside the repo; no network fetch other than the one `git clone` of AI-DLC and the package manager.
- Cap: 40 min per run, 25 stand-in replies; neither was hit.

## Commands

```
# harness and cases come from the old branch, unchanged
git archive origin/ablation-interim-2026-12-20 docs/ablation-2026-12-20 | tar -x -C $SCRATCH/x
GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/awslabs/aidlc-workflows $SCRATCH/aidlc-src
(cd $SCRATCH/aidlc-src && bun scripts/package.ts claude)        # -> dist/claude
KIT=$SCRATCH/x/docs/ablation-2026-12-20/eval-kit
node docs/eval-2026-12-23/runner/run.js run --out $SCRATCH/eval-out --kit $KIT --core . --aidlc $SCRATCH/aidlc-src/dist/claude \
  --tasks s-cart-total,h-intervals,m-ledger-import,h-router,h-regex [--sides core,aidlc,plain]
node docs/eval-2026-12-23/runner/run.js judge --out $SCRATCH/eval-out --kit $KIT --tasks s-cart-total,h-intervals,m-ledger-import,h-router,h-regex
```

Each call is `claude -p --model sonnet --output-format json --strict-mcp-config --setting-sources project,local --max-turns 400 --allowedTools <old runner's list>` (stand-in and judge: `--tools "" --setting-sources ""`), then `--resume <session>` for each stand-in reply. Hidden tests: `node --test` on a copy of the result. AI-DLC commit tested: `3f69474`. Core: this branch at the time of the run. Raw logs (calls, diffs, state) are in a scratch folder outside the repo and are not committed.
