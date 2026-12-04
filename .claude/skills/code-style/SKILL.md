---
name: code-style
description: Use when naming variables, functions or files, declaring constants, writing literal strings, or deciding whether to write a comment.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Naming & code style

Readable and simple over clever. If the project runs a linter (ESLint, Ruff, etc.) with a style
guide (e.g. Airbnb), let it be the enforcement layer; this guide states the rules behind it.

## Two rules worth enforcing everywhere

1. **No magic numbers** (small sentinel values like `-1, 0, 1, 2` are commonly exempt). Every
   other numeric literal lives in a dedicated constants file, with an `UPPER_SNAKE_CASE` name and
   a short why-comment when the value isn't self-explanatory.
2. **No free-floating user-facing text.** User-facing strings (UI copy, labels, error messages) —
   especially in a language other than the code's comment language, or any string a translator or
   designer would need to find — belong in one constants/i18n module, not scattered through logic.
   If the project has multiple human languages, keep this rule non-negotiable; a linter guard is
   ideal.

## Casing — the one rule

| Case | Applies to | Example |
|---|---|---|
| PascalCase | Components and instance-generating classes — file **and** folder | `Icon.tsx` in `Icon/` |
| kebab-case | Feature directories only | `features/user-profile/` |
| camelCase | Everything else — file **and** folder | `parseCsv.util.ts` |

- Keep suffixes that disambiguate a unit's kind (`.service.ts`, `.util.ts`, `.consts.ts`,
  `.types.ts`, `.controller.ts`, `.test.ts`).
- Hooks (if the framework has them): `useXxx`. Variables/functions: `camelCase`.
  Types/interfaces: `PascalCase`.
- Primitive constants: `UPPER_SNAKE_CASE`. Frozen semantic config objects/arrays may also use
  `UPPER_SNAKE_CASE` (`STATUS_CONFIG`, `ENDPOINTS`).

## Naming patterns

- Booleans: `is`/`has`/`should`/`can` prefix (`isOk`, `hasError`).
- Handlers: internal function `handleX`, prop/callback `onX`.
- No single-letter or cryptic names — `searchQuery` not `q`, `isSelected` not `on`. A short-lived
  catch parameter `e` in a small catch block is a commonly accepted exception.
- Prefer immutable bindings (`const` over `let`) by default.

## Comments

- **Minimal.** Comment only a non-obvious *why* — a hidden constraint, a workaround, a surprising
  invariant. Not a *what* restatement of the code below it.
- No ticket references embedded in code comments.
- No dead code, no commented-out code — delete it; version control remembers it for you.

## Imports

- Prefer path aliases over long relative import chains once nesting gets deep.
- Named exports only — avoid default exports (harder to grep/rename consistently).
- Type-only imports use the language's type-import syntax where one exists.

## General

- Prefer whichever function-declaration style the codebase already uses consistently — pick one
  (arrow-const or `function` declarations) per language/codebase and don't mix them without reason.
- Small, single-purpose functions; early returns over deep nesting.
- Validate input at system boundaries, not deep inside internals.
- Keep files under a size budget (e.g. ~500 lines); split when a file does too much.

## Verification (pre-flight)

Before delivering, re-scan the diff for: bare numeric literals outside a consts file, hardcoded
user-facing strings outside the copy/i18n module, leftover commented-out code, and casing
consistent with the table above.
