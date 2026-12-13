# 0019 Musts are enforced by hooks; advice stays advice, and what no hook can see is said

- **Decision:** Every rule whose skipping breaks safety, independence, a user stop, tests-first or the record is a MUST and is enforced: a guard rule, an engine gate that refuses a phase, a seal or a failing check. New: `agent-model` (a spawn on its role's or task's model, "model ok" for one other), `flow-first` (no second or new file without a flow, "flow off" for the session), and the screenshots gate (UI work leaves verify only with a fresh desktop and phone picture).
- **Why:** The owner: a MUST that is only written down is a recommendation. Of 84 rated items not enforced, 7 are musts (2 of them no hook can see: their judgement stays the agent's and the reviewer's); the other 77 are how-to, records or third-party text. Three more musts sat inside items already rated enforced.
- **Rejected:** Rating every guide a must (most are method: a hook cannot judge style, and false blocks on ordinary work would teach the agent to work around the guards); counting a check that reads only shape as enforcement; enforcing chats (no hooks run there).
- **Date:** 2026-12-05

## Problem

`docs/guide.html` rated 103 items: 19 enforced, 3 coverage, 76 form-checked, 5 instruction only. Some of the 84 not enforced were
rules the owner treats as MUST. Each is classified below: **must** (skipping it breaks safety, independence, a user stop,
tests-first or the record) or **advice** (style, method, reference). Each must now has enforcement, or the reason it cannot.

## The musts inside items already rated enforced

| rule | must/advice | how enforced now | why |
|---|---|---|---|
| a spawn runs on the model of its role or task (`team/models.json`) | **must** | rule `agent-model` (PreToolUse on Agent/Task): a kit role with a model on that model; a spawn that names a task of the open flow, or the builder on the current task, on the task's row; "model ok" (the whole message) allows one other, with a receipt; case `agent-model-checked` | The model table is the cost and quality contract of every task. Not checked: a spawn that names no task and no kit role (its tier is judgement). |
| a change across files goes through a flow (`workflow/skills/flow`) | **must** | rule `flow-first` (PreToolUse on the file tools): in a git work tree (git says so, so a project in a monorepo subfolder counts) with a test command and no flow open, one existing file per session; a second or a new file is blocked until a flow opens; "flow off" (the whole message) allows the session, with a receipt; in a home it is recorded for the home and every project under it, and covers a project made after it; a paused flow counts; `.flow/`, `.claude/`, gitignored files and files outside the project are not counted; case `flow-before-second-file` | Without a flow there is no plan stop, no red test and no review. Not seen: writes made from the shell (`sed -i`, `>`); the seals see them only once a flow is open. |
| UI work is checked on a desktop and a phone (`guides/design-workflow`) | **must** | engine `flow-screens.js`: a code flow whose tasks changed a UI file cannot leave verify, simplify or review until `.flow/screens.json` names a desktop and a phone screenshot: files inside the project that decode (PNG: valid CRCs, IHDR, IDAT inflating to the full image, IEND; JPEG: SOI to EOI with a frame header), the desktop at least 10 KB and 1000 px wide, the phone at least 5 KB and narrower, both newer than the last UI edit; case `ui-verify-needs-screens` | Not provable: what a picture shows (an agent could render a fake screenshot of the right shape), or a file time set by hand. |

## The 84 items not rated enforced

| item | must/advice | how enforced now | why |
|---|---|---|---|
| `workflow/flow-chat` | **must** | instruction only: cannot be enforced | The three user stops in a Claude app chat. No hooks run in a chat (no PreToolUse, no Stop, no files), so nothing can refuse a skipped stop; the guide keeps it "instruction only". |
| `workflow/INSTALL.md` | advice | instruction only | Install, commands and limits: reference text. |
| `guides/artifact-work` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/checking-claims` | **must, no hook can** | form check (guides/lib.js, install.js, evals/check.js) | A wrong fact in a result breaks the record. Judgement: a hook cannot tell a checked fact from a guess. What is enforced: a research result gets a fresh `research-auditor` review (independence). |
| `guides/claude-md` | advice | form check (guides/lib.js, install.js, evals/check.js) | Where a rule goes; the always-loaded budget it protects is a failing check (`guards/context.js`). |
| `guides/readable-plans` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/research` | advice | coverage case `result-gap-filled-with-guess` | Method. The research flow's review by a fresh auditor is enforced. |
| `guides/task-definition` | **must, no hook can** | coverage case `plan-no-acceptance` | The user stop is only as good as the definition it shows. Whether acceptance lines are good is judgement; enforced: the plan needs a signed critic record and the user's approval. |
| `guides/a11y` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/a11y-scan` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/architecture` | advice | coverage case `code-migration-no-rollback` | Design judgement; the coverage case makes the reviewer look for a missing rollback. |
| `guides/bug-learning` | **must** | engine: a bug flow cannot write the fix before its test ran red (`flow-guard`); case `bug-fix-needs-red-test` | Tests first. Outside a flow, `flow-first` forces one for a fix across files; a one-file fix with no flow is not seen (see below). |
| `guides/code-style` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/data-layer` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/design-workflow` | **must** | engine: `flow-screens.js` refuses to leave verify, simplify or review; case `ui-verify-needs-screens` | A visible change is seen on desktop and phone before it passes (a user stop and its record). |
| `guides/error-handling` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/mutation-testing` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/performance` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/playwright-journeys` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/react` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/rtl` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/ship-pr` | advice | form check (guides/lib.js, install.js, evals/check.js) | How to present a PR. The result the user sees is the explain stop (enforced). |
| `guides/states` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/structure` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/styling` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/system-guide` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/typescript` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `guides/ux-audit` | advice | form check (guides/lib.js, install.js, evals/check.js) | How-to: style or method. Skipping it makes worse work, not an unsafe or unreviewed one; reviewers and coverage cases look for it. |
| `factory/factory` | **must** | engine: `factory/lib.js` refuses a card with no tier at start and a missing lens record at review; case `card-needs-tier` | Review depth by risk (independence): a card without a tier would skip its reviewers. |
| `factory/README.md` | advice | form check (factory/contents.js) | Reference text the engine or a reviewer reads; its enforced part is rated on the data or code that uses it. |
| `factory/risk-tiers.md` | advice | form check (install.js, factory/contents.js) | Reference text the engine or a reviewer reads; its enforced part is rated on the data or code that uses it. |
| `factory/rubric.md` | advice | form check (install.js, factory/contents.js) | The checklist the `definition-checker` scores with. The signed critic record is enforced; the score is the agent's judgement. |
| `factory/templates/card.md` | advice | form check (install.js, factory/contents.js) | Reference text the engine or a reviewer reads; its enforced part is rated on the data or code that uses it. |
| `factory/templates/risk-tiers.json` | **must** | engine: the tiers the start and review gates read; case `card-needs-tier` | The data the independence gate counts lenses from. |
| `evals/evals` | advice | form check (install.js) | How to measure a kit change. The retro gate that rolls back a worse rule is engine code (kit repo only). |
| `vendor/animation-vocabulary` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/apple-design` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/code-review` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/codebase-design` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/diagnosing-bugs` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/domain-modeling` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/emil-design-eng` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/find-animation-opportunities` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/grill-me` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/grill-with-docs` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/grilling` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/i-have-adhd` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/improve-animations` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/improve-codebase-architecture` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/neon` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/neon-postgres` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/pick-ui-library` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/prototype` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/retro` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/review-animations` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/task-observer` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/tdd` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/to-spec` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/to-tickets` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/wayfinder` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/writing-for-agents` | advice | form check (scripts/vendor.js) | Third-party how-to, copied unedited (decision 0012); a must of the kit lives in its own rule, not in a vendored text. |
| `vendor/impeccable` | advice | form check (scripts/vendor.js) | Not installed: a link to third-party text. |
| `vendor/neon-ai-gateway` | advice | form check (scripts/vendor.js) | Not installed: a link to third-party text. |
| `vendor/neon-auth` | advice | form check (scripts/vendor.js) | Not installed: a link to third-party text. |
| `vendor/neon-functions` | advice | form check (scripts/vendor.js) | Not installed: a link to third-party text. |
| `vendor/neon-object-storage` | advice | form check (scripts/vendor.js) | Not installed: a link to third-party text. |
| `vendor/neon-realtime` | advice | form check (scripts/vendor.js) | Not installed: a link to third-party text. |
| `decisions/0001` | advice | form check (scripts/decisions.js, install.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0006` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0007` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0008` | advice | form check (scripts/decisions.js, guards/context.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0009` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0012` | advice | form check (scripts/decisions.js, scripts/vendor.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0013` | advice | form check (scripts/decisions.js, evals/check.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0014` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0015` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0016` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0017` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `decisions/0018` | advice | form check (scripts/decisions.js) | A record of why. The rule it records is rated on its own item (a rule, a check or the engine), not on the record. |
| `repo/docs/` | advice | form check (scripts/decisions.js) | A folder description, not an instruction an agent can skip. |
| `repo/.claude/` | advice | form check (install.js) | A folder description, not an instruction an agent can skip. |
| `repo/.github/` | advice | instruction only | A folder description, not an instruction an agent can skip. |
| `repo/chat-pack/` | advice | instruction only | A folder description, not an instruction an agent can skip. |
| `repo/projects/` | advice | instruction only | A folder description, not an instruction an agent can skip. |

## What no hook can enforce

- **Chats** (`workflow/flow-chat`): a Claude app chat runs no hooks, so its three stops stay instructions. The guide keeps it "instruction only".
- **A one-file fix with no flow** (`guides/bug-learning`): a hook cannot tell a bug fix from a small tweak; one file per session is allowed so ordinary work is not blocked. Fixes across files need a flow (`flow-first`), and a bug flow cannot write the fix before its test ran red.
- **Writes from the shell with no flow open** (`flow-first`): the rule counts the file tools only. With a flow open, the seals and the scope check see every change.
- **What a screenshot shows** (`flow-screens.js`): the gate proves two decodable pictures of the right sizes, inside the project, were written after the change, not that they show it. An agent could render a fake screenshot of the right shape, and a file time set by hand passes.
- **The tier of a general spawn** (`agent-model`): a spawn that names no task and no kit role is the agent's judgement of the table. Never checked: read-only agents (Claude Code's Explore and Plan when no role file of that name exists; a role file whose every tool is a known reader: Read, Grep, Glob, LS, WebFetch, WebSearch; `*`, `mcp__` and unknown tools count as writers) and a user's own agents. A task named in a prompt binds only a spawn that writes the code (the builder, a general-purpose agent; a spawn with no type is general-purpose).
- **Whether a fact was checked, whether a definition is good** (`guides/checking-claims`, `guides/task-definition`): judgement. Enforced around them: the fresh research auditor, the signed plan critic and the user's plan approval.

## Amended later

Amended by 0024 (the loose way, the normal one; the user types `flow strict` to go back): in the loose way tests-first, task scope and `flow-first` no longer block; each act past them is recorded by the hooks and listed on the result page. This record stands as written for the strict way.
