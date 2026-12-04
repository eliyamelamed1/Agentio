---
name: react
description: Use when creating or editing a React component, hook, or form: component file shape, function style, presentational components, and file uploads.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# React + TypeScript conventions

Goal: every component file looks the same. Keep it readable and simple — do not over-engineer.

## File format (apply to every component file)

- Pick one function style for components (function components as `const` arrow functions is a
  common, framework-idiomatic choice) and apply it consistently — no class components, no default
  exports.
  ```tsx
  export const StatusBanner = ({ status }: { status: Status }) => { /* ... */ };
  ```
- Whatever function style you pick for components, apply it to hooks, handlers, and helpers too —
  consistency across a file matters more than which style you picked.
- Custom hooks follow the same function-style convention as components.
- Keep component files around ~100 lines as a normal target, not a hard error — split when a file
  does too much (see `structure`).

## Presentational components, logic in hooks

Components render; logic lives in feature-level hooks. A component takes data via props (or calls
its own feature hook at the screen/page level) — child components stay dumb. Route all HTTP
through one data-layer module (see `data-layer`); a component never calls the fetch API
directly.

```tsx
// screen: wires a hook to its children
export const UserScreen = () => {
  const { busy, status, save } = useUserForm();
  return <UserForm busy={busy} onSave={save} status={status} />;
};
```

## Modern React idioms worth defaulting to

- Ref-as-prop instead of a manual ref-forwarding wrapper, on React versions that support it.
- A generated-id hook (e.g. `useId`) for associating a label with its input, instead of a
  hand-rolled counter or literal string id.

## State & forms

- Local UI state via the framework's built-in state/reducer hooks inside feature-level hooks.
- A plain controlled-input + state approach is a reasonable default without pulling in a form
  library, for simple forms; reach for a form library once validation/field-count complexity
  justifies it. Validate at the boundary, and source message text from your project's copy
  module.
- For file uploads/drag-and-drop, prefer an established library over a hand-rolled
  drag-and-drop implementation — it's a surprisingly deep problem (keyboard access, drag events
  across browsers, accessible fallback).

## Variant maps, not ternary chains

Fixed variants resolve via a lookup map, not a chain of ternaries:

```tsx
const STATUS_CONFIG: Record<StatusKey, StatusConfig> = {
  ok: { label: 'OK', icon: 'check-circle', modifier: styles['pill--ok'] },
  warning: { label: 'Warning', icon: 'alert-triangle', modifier: styles['pill--warning'] },
};
```

## Lint gates worth having (if the project uses a linter)

- No magic numbers — numeric literals live in a constants module (see `code-style`).
- No user-facing string literals outside the copy/i18n module.
- No comments unless the *why* is genuinely non-obvious.
- No premature abstraction — don't add props the current screen doesn't use yet.

## Verification (pre-flight)

Before delivering, re-check: the component is presentational (logic lives in a hook, not inline);
no direct `fetch` call in a component; any fixed set of variants uses a lookup map, not chained
ternaries; and the file stays near the size target or has a good reason not to.
