# Risk tiers

How much review a change needs. The tier comes from what the change touches, not from who wrote it: the highest row that
matches wins. The author never lowers it; the user may raise it before the plan is approved. The names and lenses are data:
`templates/risk-tiers.json`, overridable per project with `factory.tiers`. Every tier ends the same way: **the user checks the
result on the explain page. There is no auto-pass** ([record 0011](../../docs/decisions/0011-the-result-is-always-shown-to-the-user.md)).

| tier | takes | review lenses (each its own record, its own fresh agent) |
|---|---|---|
| low | nothing a user can see: tests, docs, tooling, internals with no contract change | code |
| medium | a visible change; a shared contract or shared domain logic; a safety file (CI, hooks, agent settings) | code, security |
| high | sign-in, deleting or rewriting user data, schema migrations, AI prompts, backup and restore; the exact change is spelled out on the plan page | code, security, second |

## Lenses: different lens, different agent, different checklist

| lens | record | signed as (class) | checklist (`review.md`) |
|---|---|---|---|
| code | `.flow/REVIEW.md` | `codebase-owner` (code); research: `research-auditor` (result) | does the code do the plan and only that; edge cases; tests that would catch a bug |
| security | `.flow/REVIEW-security.md` | `codebase-owner` (code); research: `research-auditor` | input handling, secrets, authorization, dependency changes, unsafe file or shell use |
| second | `.flow/REVIEW-second.md` | `codebase-owner` (code); research: `research-auditor` | gets only the diff and the acceptance lines, not the first review: what would break in production; each acceptance line, one by one |
| page | `.flow/REVIEW-page.md` | `user-advocate` (page) | optional, for UI or page work: only when the plan says `"lenses": ["page"]` |

## Rules

- **One record per lens, one reviewer per record.** A lens record starts with one signed header, then `Lens: <lens>`, then at
  least one finding line (`- ...`) or the line `no findings`, and a `RESULT: PASS` or `RESULT: FAIL` line.
- **Each record goes through the independence check, one file at a time** (`team/INDEPENDENCE.md`): the content is what the
  reviewer intended to write, the writer did not write the work, the role reviews that class, the hash is of the work now.
- **Different lens, different agent.** In strong mode (the hooks name each agent) the agent behind the final content of one lens
  record may not be behind another's; a draft that another agent fully replaced counts for no one. The builder signs none.
- **Weak mode is honest about its limit:** when the hooks name no agent, only the headers and the hashes are checked, so one
  agent writing every lens cannot be told apart from three.
- **`STATE next` names what is missing.** Out of review it lists each lens record that is missing or refused, and why. A valid
  lens record that says FAIL sends the flow back to build, like a failed code review; its records are kept as
  `REVIEW-<lens>-<round>.md`.
- **Kept out of the repo.** The tier is copied into the flow state when the flow opens and again when the plan is approved; from
  then on the state is the truth, and a card that says another tier is rewritten from it.
- **No visible change is proved, not claimed:** for a low card that touches screen files, identical before and after pictures.
