---
name: design-workflow
description: Use for a visible UI change in a code repository, before any code: before and after on desktop and phone, approval, then build.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Design first

A visible change is shown and approved **before** any code is written. Logic-only work (a bug with
no visual change, data, server) skips this.

You need one place where before and after sit side by side: a shared canvas, or one HTML page that
shows both. Use whichever the project already has, and say which in the plan.

## Files

| File | What | Changes when |
|---|---|---|
| **Source of truth** (design system and one board per screen; a board is one screen state drawn on the canvas or page) | tokens, writing rules, shared components, every screen as it is in the product today | only after an approved change |
| **Changes · <task>** (one per task) | the task's proposals under review: new and changed boards, options | every proposal |

**Never put an unapproved idea in the source of truth.** Every proposal, and every revision of one,
is drawn only in the task's own Changes file, so parallel work never writes the same file.

## Designing

Keep the project's existing design language: new controls are built from components the page already has.

- **Design for the real setting** the product is used in (one hand busy, a glance from arm's length, a slow phone): large
  touch targets, readable steps, nothing that times out.
- **Error and empty states are part of the design:** say what went wrong and what to do next, no apology, no blame. The
  empty state is what every first-time user sees.
- **Copy:** every user-facing string lives in the owning feature's constants file, never inline. Fine print gets the same
  plain-language pass as headings.
- Status is never conveyed by color alone (`a11y` for the semantics). Wording is checked by the `user-advocate` agent.

Lessons, each a frame the mock must have:

- **The no-op state of every control:** what reset and apply look like when nothing changed (disabled or hidden), and what
  an option that leaves zero results does (hidden). Check: a "nothing selected" frame.
- **The thin-data frame:** every screen built from rows or strips gets a 1-item and a 2-item frame. No frame with data
  renders an empty page.
- **Where the page lands** after every choice (sort, filter, tab, clear, save): top of results unless stated.
- **The logo is a link** on every page, the home page included.
- **Option lists come from the data:** a filter or example offers only what real data contains, with counts.
- **Every entity screen says what its owner sees.**

## Proposing a change (in the Changes file)

1. Read the current screens first, so "before" is real.
2. For each change add a row: a title naming the change, then **before · desktop**, **after · desktop**,
   **before · phone**, **after · phone**. A flow = one row per step. Options = extra "after" boards.
3. Real content and real tokens, at real sizes (desktop 1440 wide, phone 390 wide). After the build, the flow leaves verify only
   with a desktop and a phone screenshot of the result, taken after the last UI edit, named in `.flow/screens.json`.
4. Everything the reader needs lives in the Changes file, not only in chat: beside every row a note
   with what changes, why, what is decided, and the open questions (each with its options, pros and
   cons, and a recommendation). Update a note when a decision is made.
5. Tell the reader in 2–4 lines what changed and ask for a decision per item. Never build before an
   explicit approval, small visible fixes included.

## After approval

1. Build from the approved version only, never from a board still marked open.
2. **In the same change, copy the approved boards into the source of truth**, exactly as approved,
   and update the shared tokens if one changed.
3. Mark the rows merged once the change merges. Nothing is deleted, so the proposal stays visible.

## Rules

- **Keep every design; the product matches it.** An approved board is never lost or overwritten.
  What ships matches the board; a difference is a bug unless a new design is approved first.
- Patterns already in the design system are reused without a new approval. Name the patterns a
  change uses; only a new pattern goes to the reader.
- One open proposal per screen at a time. Resolve it before stacking another on the same screen.
- Phone is not optional: show both widths, unless desktop-only was said.
