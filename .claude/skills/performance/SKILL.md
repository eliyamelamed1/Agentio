---
name: performance
description: Use when tempted to add memoization, when rendering large lists or tables, or when changing a hot-path algorithm's loops, caps or budgets.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Performance policy

**Pragmatic, not reflexive.** Write straightforward code first; optimize only against a real,
observed problem.

## UI — memoization

- Do **not** wrap components in a memoization helper or sprinkle memoized callbacks/values by
  default "just in case."
- Add memoization only for a concrete, observed issue (visible jank, a measured re-render storm) —
  and leave a one-line *why* comment explaining the observation that justified it (this is one of
  the few comments worth writing — see `code-style`).
- Keep components small and presentational — they re-render cheaply by nature, which removes most
  of the need for memoization in the first place.
- Use stable keys on rendered lists (real ids), never an array index.
- Plain rendering is the default; reach for virtualization only once a list/table demonstrably
  lags with real data volumes — don't pre-emptively virtualize a list that's always small.

## Hot-path / algorithmic code

- Identify where the real hotspot is (usually a search, sort, or matching algorithm — rarely the
  view layer) before optimizing anything.
- If the hot path has safety caps/budgets (a max search depth, a max candidate count, a step
  budget) — **never remove or "simplify away" a cap** without first understanding what worst case
  it exists to bound.
- An imperative style in a hot loop (explicit loops/mutation instead of allocation-heavy
  functional chains) can be a deliberate, justified trade-off inside a genuinely hot path — don't
  "clean it up" into a slower idiomatic rewrite without measuring first.
- If a hot path gets slower, tune its caps/budgets with a benchmark and a test backing the change
  — don't restructure blindly on a hunch.

## Bundling / dependencies (if applicable)

- Prefer named imports for tree-shaking where the bundler supports it.
- Route-level code-splitting is a reasonable later optimization once a bundle actually grows large
  — not something to reach for up front.
- Heavy computation (parsing large files, running an algorithm, generating a report) belongs on
  whichever side of a client/server boundary can do it once and cache/stream the result — avoid
  doing heavy work repeatedly in a UI thread.

## Verification (pre-flight)

Before adding any memoization or caching, ask: is there a measured problem, or am I guessing? If
guessing, don't add it. Before changing a hot-path cap/budget, confirm a benchmark exists (or add
one) and a test pins the new bound.
