---
name: typescript
description: Use when writing or editing TypeScript: typing props or DTOs, creating a union or fixed value set, reaching for an enum or any, or writing type-only imports.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# TypeScript conventions

Prefer `strict: true` everywhere. These are shape/idiom conventions, independent of any one
project's folder layout.

## `interface` vs `type`

- **`interface` for object/props shapes**: `interface UserProps { id: string; name: string }`.
- **`type` for unions, intersections, and mapped/derived types**:
  `type Status = 'idle' | 'ok' | 'error'`.

## Fixed value sets → const object + derived union (avoid `enum`)

```ts
type StatusKey = 'ok' | 'warning' | 'error';

const STATUS_CONFIG: Record<StatusKey, { label: string; icon: string }> = {
  ok: { label: 'OK', icon: 'check-circle' },
  warning: { label: 'Warning', icon: 'alert-triangle' },
  error: { label: 'Error', icon: 'x-circle' },
};
```

- Declare the union type, then a `Record<Union, Config>` map — the compiler enforces completeness
  (adding a new union member forces every map to handle it, unlike a plain `enum` + `switch`).
- When you also need a runtime list of values, use an `as const` object and derive
  `(typeof X)[keyof typeof X]`, then `Object.values(X)` for the options list.

## Where types live

- Keep DTO/API/cross-boundary types in one single-source file per boundary — both sides of a
  client/server (or module/module) boundary import from there, never redeclare a payload shape
  inline in two places.
- Component prop interfaces: at the top of the component's own file. Hook/state-container
  interfaces: in that hook's own file, exported if consumers need the shape.
- A transport/entry module may re-export commonly used types for convenience, but the type's
  single source of truth stays in one place.

## No `any`

- Never `any`. Use `unknown` at boundaries and narrow it (a `toNumber(v: unknown)`-style guard is
  the model), or write the real type.
- Caught errors: `catch (e)`, then narrow/cast at the point of use — `(e as Error).message`.

## Type imports & aliases

- Use the language's type-only import syntax (`import type { Foo } from '...'`) for type-only
  imports — required under some compiler flags (e.g. `verbatimModuleSyntax`), and good hygiene
  regardless.
- Prefer configured path aliases over long relative import chains.
- Be consistent about whether internal imports carry a file extension — match whatever the
  project's module resolution mode expects, and don't mix styles within one package.

## Generics & inference

- Prefer inference; add explicit generics only when inference fails or the public API benefits
  from being explicit (e.g. `useFetch<T>(url)`).
- Give generic parameters meaningful names when there is more than one (`TItem`, not bare `T`/`U`).

## Verification (pre-flight)

Before delivering, re-check the diff for: any `any` that should be `unknown` + narrowing, an
`enum` that could be a const-object + union, a DTO shape redeclared instead of imported from its
single source, and missing `import type` on type-only imports.
