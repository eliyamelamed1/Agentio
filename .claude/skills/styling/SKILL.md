---
name: styling
description: Use when creating or editing styling: style module files, design tokens, class names, status and state colors, breakpoints, or bidirectional (RTL/LTR) layout.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Styling conventions

Pick one styling approach for the project (CSS Modules, a CSS-in-JS library, a utility framework,
plain SCSS/CSS) and apply it consistently — mixing several styling systems in one codebase adds
cost without benefit. The example below assumes CSS Modules with a preprocessor, but the
principles generalize to whichever approach you use.

## Colocated component styles

If using CSS Modules, give every component a sibling style module imported as `styles`:

```tsx
// StatusBanner.tsx
import styles from './StatusBanner.module.scss';
<div className={`${styles.banner} ${styles['banner--ok']}`}>
```

- Class naming: a base block class (`.banner`, `.pill`) + `--modifier` variants
  (`.pill--ok`, `.pill--sm`).
- Compose variant classes through a config map (see `typescript` / `react`), not a
  chain of ternaries.

## Every visual value comes from one tokens source

Read colors/radii/shadows/spacing from a single shared tokens file, imported wherever styles are
written:

```scss
@use '../../../styles/tokens' as t;

.banner {
  margin-top: t.$sp-4;
  border-radius: t.$radius-md;
  background: t.$status-ok-bg;
  border: 1px solid t.$status-ok-border;
}
```

- **Never hardcode a hex/radius/shadow/spacing value that already exists as a token.** A new
  design value goes INTO the tokens file first — it is the single source of truth for those
  values.
- Use a consistent spacing scale (e.g. a base-4 scale) and named radius/shadow scales rather than
  ad hoc pixel values.
- **Status/state colors have fixed semantic meaning** once assigned (e.g. success = green,
  warning = amber, error/danger = red) — don't repurpose a semantic color token for an unrelated
  meaning elsewhere.
- Shared visual patterns (focus rings, card shells, text truncation) belong in one shared
  mixins/utilities file — check there before writing a new one.

## Typography & layout

- Define font-stack and font-weight as tokens rather than inlining font names/weights per
  component.
- Define breakpoints as tokens, not inline pixel comparisons scattered through the codebase.

## Bidirectional layout (RTL/LTR)

If the project supports more than one writing direction (see `rtl` for the review checklist):

- Prefer **logical CSS properties** (`margin-inline-start`, `padding-inline`,
  `inset-inline-end`) and flex/grid `gap` over physical `left`/`right` properties, so layout
  follows the document's actual direction automatically.
- Decorative pseudo-element glyphs (e.g. a checkmark inserted via `content:`) should use content
  that a screen reader will skip, or be marked decorative — don't let generated content become
  unlabeled "read text" for assistive tech.

## Don'ts

- No `!important`, no specificity hacks — fix the selector/structure instead.
- No global styles outside the one designated global stylesheet entry point.
- No raw, uncommented pixel values when a token or an existing comparable pattern already covers
  that value — match neighboring styles rather than inventing a new one-off number.

## Verification (pre-flight)

Before delivering, re-check the diff for: any hardcoded color/spacing/radius value that should be
a token, any physical `left`/`right` property in a bidirectional-layout project that should be
logical, and any new global-scope style that escaped the single global stylesheet.
