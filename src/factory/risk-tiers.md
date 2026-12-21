# Risk tiers

How much review a change needs. The tier comes from what the change touches, not from who wrote it: the highest row that
matches wins. The author never lowers it; the owner may raise it before the plan is approved. The names and lenses are data:
`templates/risk-tiers.json`, overridable per project with `factory.tiers`. Every tier ends the same way: **the owner checks the
result. There is no auto-pass** ([record 0011](../../docs/decisions/0011-the-result-is-always-shown-to-the-user.md)).

| tier | takes | review lenses (each its own record, its own fresh agent) |
|---|---|---|
| low | nothing a user can see: tests, docs, tooling, internals with no contract change | code |
| medium | a visible change; a shared contract or shared domain logic; a safety file (CI, hooks, agent settings) | code, security |
| high | sign-in, deleting or rewriting user data, schema migrations, AI prompts, backup and restore; the exact change is spelled out on the plan page | code, security, second |

## Lenses: different lens, different agent, different checklist

| lens | reviewer | checklist (`review.md`) |
|---|---|---|
| code | a fresh `codebase-owner`; research: `research-auditor` | does the code do the plan and only that; edge cases; tests that would catch a bug |
| security | a fresh `codebase-owner`; research: `research-auditor` | input handling, secrets, authorization, dependency changes, unsafe file or shell use |
| second | a fresh `codebase-owner` | gets only the diff and the acceptance lines, not the first review: what would break in production; each acceptance line, one by one |
| page | a fresh `user-advocate` | optional, for UI or page work |

- One reviewer per lens, a different agent per lens; the builder signs none. Nothing enforces this: it is the agent's practice.
- A lens that finds a problem sends the work back to build.
- The tier is the card's; the owner may raise it before approval, nobody lowers it.
- No visible change is proved, not claimed: for a low card that touches screen files, identical before and after pictures.
