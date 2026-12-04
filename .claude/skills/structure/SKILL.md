---
name: structure
description: Use when you are about to create a new file, module or component, name a folder, split a file over the size limit, or decide where new code goes.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Folder structure & organization

**This project:** source in `{{config.paths.source}}`, tests in `{{config.paths.tests}}`.

Keep it readable and simple — do not over-engineer. If the project has a structure test or lint
boundary rules, treat those as the executable source of truth; this guide states the general
principles behind them.

## Core principles

- **One-way layering**: HTTP/UI shell → domain/business logic → generic utilities. A lower layer
  never imports a higher one.
- **One barrel per module.** Domain/feature code lives behind exactly one public entry point
  (`index.ts`, `__init__.py`, or equivalent); outside code imports only that barrel, never a deep
  internal path.
- **Never import your own barrel from inside the module** — files inside a module import siblings
  directly (avoids import cycles).
- **Generic/shared code never imports feature-specific code.** A hypothetical unrelated feature
  should be able to use shared/common code as-is.
- A domain "engine" or "core" that several features depend on can itself be sealed behind its own
  single barrel, with a declared one-way dependency between engines (e.g. engine B may depend on
  engine A, never the reverse) — useful once a codebase has more than one non-trivial domain layer.

## Suggested layout shape

```
src/
  <entry point(s)>              # app wiring / composition root
  common/ (or shared/)          # generic-only code — reusable by an unrelated feature as-is
    utils/<name>/               # folder-per-unit pure helpers
    consts/<area>/              # constants grouped by area
    types/<area>/
  features/<feature>/           # one folder per domain/feature
    index.ts                    # the feature's ONLY public surface
    components|services/...     # internals — never imported from outside the barrel
  _tests/ (or __tests__/)       # tests, per whichever convention this project picked
```

Name the top-level folders once, at the top of the project's copy of this guide, and apply them
consistently. Don't invent a second convention for a later feature.

## Naming

| Case | Applies to | Example |
|---|---|---|
| PascalCase | Components / instance-generating classes — file **and** folder | `Icon.tsx` in `Icon/` |
| kebab-case | Feature/domain directories | `features/user-profile/` |
| camelCase | Everything else — file **and** folder | `parseCsv.util.ts` |

- Keep suffixes that disambiguate a unit's kind (`.service.ts`, `.util.ts`, `.consts.ts`,
  `.types.ts`, `.controller.ts`, `.test.ts`) — fix the suffix vocabulary once, use it everywhere,
  and never let a dot-segment be anything other than one of those declared roles.
- Primitive constants: `UPPER_SNAKE_CASE`. Types/interfaces/components: `PascalCase`.
  Functions/variables: `camelCase`. Hooks (if applicable): `useXxx`.

## Imports

- Prefer path aliases over long relative chains once nesting exceeds 1–2 levels.
- Named exports over default exports — easier to grep and rename safely.
- Type-only imports use the language's type-import syntax where available.
- **Feature-barrel rule:** from outside a feature/module import ONLY its barrel; from inside,
  import files directly.

## Tests

- Pick once whether tests live in a dedicated tests folder or are colocated with source, then
  apply that choice uniformly — don't mix conventions within one codebase.
- Mirror the source file's basename in the test file name.
- A single aggregated test folder per feature is a reasonable default for larger features;
  per-unit test folders suit small, generic, shared units.

## Where new code goes

| Adding… | Put it in | Then |
|---|---|---|
| a new rule for an existing domain | that domain's internal utils/services folder | re-export from the domain's barrel only if outside code needs it |
| a new HTTP endpoint / UI route | a new feature module (router+controller, or page+hook) | register it in the app's composition root |
| a constant/number specific to one feature | that feature's `consts/` | avoid inline magic numbers |
| a constant/number generic across features | shared `consts/` | same |
| a pure helper specific to one feature | that feature's `utils/` | add a test |
| a pure helper generic across features | shared `utils/` | add a test |

## Don'ts

- Never write scratch/working files into the repo root — use the project's designated source/docs
  locations.
- Never let a shared/generic layer import from a feature-specific layer.
- Never give a module two barrels; never import a module's own barrel from inside it.
- Keep files under a size budget (e.g. ~500 lines) — split by responsibility, not just line count.

## Verification (pre-flight)

Before delivering a structural change, re-check: no barrel-boundary violation introduced, the
naming table respected, no new file landed at the repo root, and any structure-test equivalent in
this project still passes.
