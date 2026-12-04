---
name: a11y
description: Use when building or editing tables, status feedback, buttons, forms, file-upload zones, or any interactive control: accessibility and bidirectional-layout semantics.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Accessibility

Prefer native semantics correctly over reaching for a headless/ARIA-heavy library by default —
most of what follows is "use the right native element," not "add more ARIA."

## Status announcements

- Success/informational feedback → `role="status"` (announced politely, doesn't interrupt).
  Errors → `role="alert"` (announced assertively — interrupts). Build one shared status/banner
  component that already does this correctly, and reuse it rather than inventing new ad hoc
  banners per screen.
- Decorative glyphs added via CSS (e.g. a checkmark inserted with `content:`) should be excluded
  from the accessibility tree, not read aloud as meaningless text.

## Tables (data grids, reports)

- `<th scope="col">` on column headers (`scope="row"` for row headers).
- If a column is sortable, its header exposes `aria-sort` reflecting the current sort state.
- A data table needs a programmatic name: a `<caption>` (visually hidden if needed) or
  `aria-label`.
- Row-level actions must be reachable by keyboard — real `<button>` elements inside cells, never
  a clickable `<div>`/row with only a mouse handler.

## Controls

- Icon-only buttons need an accessible name via `aria-label`.
- Anything clickable is a real `<button>` or `<a>` — never a `<div>`/`<span>` with an `onClick`.
- Keep a visible focus ring everywhere; never remove an outline without providing an equivalent
  visible replacement.
- While an action is running/disabled, use the real `disabled` attribute — don't fake disabled
  styling while leaving the control operable.

## Forms & uploads

- Every input has an associated `<label>` — link them explicitly (a generated-id hook is a good
  way to keep the `id`/`for` pairing correct when ids are dynamic).
- Validation errors are associated with their field via `aria-describedby` and announced (pair
  with `role="alert"` when an error first appears).
- A drag-and-drop upload zone must stay keyboard-operable: the underlying file input is focusable,
  Enter/Space opens the file picker, and the accepted-file-types hint is readable text — not
  conveyed only through color or an icon.

## Bidirectional layout (RTL/LTR)

- In a right-to-left document, keyboard interaction order and `aria-sort` follow logical reading
  order automatically — don't manually swap arrow-key meanings to "compensate."
- Use logical CSS properties (see `styling` and `rtl`) so focus indicators and spacing mirror
  correctly in either direction.
- Accessible/screen-reader text should come from the same copy source as the visible text — don't
  maintain a second, drifting copy of the same label for assistive tech.

## Never encode meaning in color alone

Any state or category conveyed by color (status, severity, selection) needs a second channel too
— an icon, a text label, or a pattern — for users who can't distinguish the colors.

## Verification (pre-flight)

Before delivering, re-check: every status/error message uses the right announcement role; every
clickable element is a real interactive element, not a styled `div`; every icon-only control has
an accessible name; focus rings are intact; and no state is conveyed by color alone.
