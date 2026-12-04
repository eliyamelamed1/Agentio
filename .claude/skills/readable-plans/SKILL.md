---
name: readable-plans
description: Use when writing or formatting an implementation or strategy plan (plan mode or any plans folder): the house format for scannable, conclusion-first plans.
applies: any task
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Readable plans — house format

Optimize for a skimming reader who decides in ~30 seconds whether to approve. Front-load the
conclusion; bury nothing important below the fold (BLUF / inverted pyramid).

**The reader reads only the top**: distill. Plans are written in
**{{config.language}}**. Everything after "For you" sits in `<details>` blocks for agents.

## Required header (in this order)
1. `# <Title> — Implementation Plan`
2. **TL;DR** — 3–4 bullets: the problem, the fix, the reader's part, the first deliverable.
3. **For you, a 2-minute read** — at most 20 lines, no jargon: what we build, and each decision needed
   with a recommendation. Then a horizontal rule; everything below is collapsed (`<details>`), starting with:
4. A **Description** of high-level bullets: goal, root cause, the deliverables, the scope chosen.
5. A **Summary** with one block per part (`**Part A — …**`), each a bulleted breakdown of:
   *What I do* · *What you get* · *Risk* — with branch/files/done folded into the relevant part.
6. A **Test catalog** — comes right after the Summary. See its own section below.
7. A **Table of contents** linking every `##`. Headings must be anchor-clean: NO emoji, colons,
   or em-dashes (they corrupt the auto-generated slug and break the links). Number with periods
   (`A1.`) and put risk markers in the body, not the heading.

## Test catalog (required, after the Summary)
Every plan that changes behavior MUST include a Test catalog enumerating the tests, placed
immediately after the Summary, so the reader sees the proof-of-correctness up front.
- **Organized by feature, then by action.** One big heading per feature; under each, the groups
  `[ADD]`, `[MODIFY]`, `[REMOVE]`, `[KEEP]` (regression) versus the existing suite. Write "None."
  for empty groups — never omit a group.
- **List the concrete test titles** (unit AND e2e), not "add tests". Each title is a **full,
  plain-language behavioral sentence** describing the scenario and the expected outcome — no
  internal jargon or shorthand (e.g. never "count 2"; say "reports it occurred 2 times").
- **Cover all cases + all edge cases + regression** — the catalog is the coverage contract.
- **Domain terms from the project's glossary in titles** — never a code identifier or abbreviation.
- Note the file path for each group, and flag any cross-format limitation (e.g. a sample format that
  cannot represent a field) rather than silently dropping coverage.

## Scannability rules
- First sentence of each section states its point.
- Prefer **tables** (before/after, option compares, file lists) and **bullets** over prose.
- Break each label's content into its own sub-bullets — never a long semicolon-run sentence.
- Show a **before/after snippet** for every change that touches code or config.
- `> callout` the one thing that must not be missed.
- `<details>` blocks hide deep/optional detail (progressive disclosure).
- Short sentences; whitespace between sections; descriptive headings (readers scan headings first).
- A **risk legend** (🟢 safe / 🟡 vetted / 🔴 structural) when phases differ in risk.

## Required sections
- **Test catalog** — right after the Summary (see above). Required for any behavior change; lists unit + e2e titles.
- **Objective** — the goal you were given + how you investigated it.
- **Why / Context** — the problem + intended outcome.
- **What you'll see on screen** — REQUIRED for any user-visible change, placed **before** the Plan:
  the screen before, the screen after, and what is blocked versus allowed. Sketch it (ASCII, a
  table, or a described mockup) — do not describe it in prose alone. The reader must be able to
  approve the *shape* of the UI here, not discover it after it is built.
- **Plan** — phased; each phase ends green/testable, and is **measure-first** when the goal is
  performance (record a before/after number; keep a change only if it measurably helps).
- **Deliberately NOT doing** — the scope guard.
- **Verification** — exact commands + the bar for "done", and **how many times each command runs**:
  the fast per-iteration checks (one test file; the smoke check) versus the final gate. The full e2e
  suite runs **once**, at the gate — never as a per-iteration or flake-chasing check.

## Anti-patterns
- Walls of prose. "TBD" / "handle edge cases". Detail placed above its own summary.
- Emoji or punctuation in headings (breaks ToC anchors). A few section/risk markers in body only.
- A standalone "at a glance" metadata table when those facts fit better inside each part's summary.
