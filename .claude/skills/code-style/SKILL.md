---
name: code-style
description: Use when naming variables, functions or files, declaring constants, writing literal strings, or whether to comment.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Naming & code style

Readable and simple over clever. A project linter, if any, enforces; this guide states the rules.

## Two rules worth enforcing everywhere

1. **No magic numbers** (small sentinel values like `-1, 0, 1, 2` are commonly exempt). Every
   other numeric literal lives in a dedicated constants file, with an `UPPER_SNAKE_CASE` name and
   a short why-comment when the value isn't self-explanatory.
2. **No free-floating user-facing text.** User-facing strings (UI copy, labels, error messages) —
   especially in a language other than the code's comment language, or any string a translator or
   designer would need to find — belong in one constants/i18n module, not scattered through logic.
   With several human languages this rule is non-negotiable.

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

- **Minimal.** Comment only a non-obvious *why*, never a *what* the code already says.
- No ticket references embedded in code comments.
- No dead or commented-out code: delete it; git remembers.

## Imports

- Prefer path aliases over long relative import chains once nesting gets deep.
- Named exports only — avoid default exports (harder to grep/rename consistently).
- Type-only imports use the language's type-import syntax where one exists.

## General

- One function-declaration style per codebase (arrow-const or `function`), the one it already uses.
- Small, single-purpose functions; early returns over deep nesting.
- Validate input at system boundaries, not deep inside internals.
- Shared logic in one place (DRY), one job per file.

## Size: per line and function, not per file

Counting lines per file rewards packing. `STATE verify` formats the lines you added (`commands.format`,
else the kit's: one statement per line, long comments wrapped); functions over 40 lines and lines
over 140 characters it cannot fix are notes on the result page, never a failure.

## Verification (pre-flight)

Before delivering, re-scan the diff for: bare numeric literals outside a consts file, hardcoded
user-facing strings outside the copy/i18n module, leftover commented-out code, casing
consistent with the table above, and the readable-code notes in `.flow/VERIFY.md`.
