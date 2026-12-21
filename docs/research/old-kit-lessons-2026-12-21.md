# Which lessons of the old kit still matter for the core?

**Found.** Read from the kit's own records (21 Dec); every number is in its source file.
- On 5 small tasks the old flow won 1 of 5 against one plain prompt and cost far more time and money (`docs/flow-vs-prompt-2026-12-16.md`). Tier 0 now skips interview and plan.
- Hooks that guess were mostly friction: of 216 blocks, 7 stopped a real mistake (`docs/hooks-effectiveness-2026-12-14.md`). The core keeps five rules.
- Full local test runs were a large share of working time and the "checks red" blocks were timeouts (same file; decision 0026). The skill runs only the tests of changed files.
- Waiting for the owner dominated working time (`docs/flow-stats/2026-12-20-slim-the-kit-to-3-tiers-0-1-2-keeping-factory-card.json`; decision 0024). No stops after `go`.
- A reviewer told to find problems always finds some: ask what each removed test line leaves unchecked (decision 0029). One review round.
- Raw traces beat summaries; one eval run cannot separate two sides, so use at least 10 judge runs with swapped order (`docs/meta-harness-2026-12-18.md`).

**Sources and trust.** The repo's own measurements: reliable for this kit, small samples. The meta-harness paper notes: secondary.

**Conclusion.** The core applies the first five; the last is in `src/evals/compare.md`.

**Supports.** Decisions of `docs/rebuild-2026-12-21/`, PR 163.
