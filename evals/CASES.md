# Case format

Three kinds, one id space (an id is used once across the kit's cases and a project's). Kit cases live in `evals/cases/`; a
project's in the folders its `agentio.config.json` names (`"evals": { "casesDirs": [...] }`), with the same layout. Cases are
generic and invented: no private names, paths or data.

## Level 1, mechanics: `mechanics/<id>.json`

Steps run in order against a freshly installed kit (repo mode; `"mode": "home"` for a home). Each step does one thing:

| step | does |
|---|---|
| `{ "cli": ["next"] }` | the installed `flow-state.js` |
| `{ "say": "ok" }` | a user prompt through the launcher |
| `{ "write": "src/a.js", "content": "...", "agent": "builder-1" }` | a Write tool call (by a sub-agent when `agent` is set); it lands if allowed |
| `{ "bash": "git push origin x", "agent": "..." }` | a Bash tool call |
| `{ "spawn": { "subagent_type": "builder", "model": "sonnet", "prompt": "..." } }` | an Agent tool call (a sub-agent spawn) |
| `{ "stop": true }` | the end of a turn |
| `{ "planReady": { "critic": false, "author": "main", "tasks": [...] } }` | a plan, its page, and (unless `critic: false`) its critic's record |
| `{ "explainPage": true }` | the explain page built from the kit's fixture |
| `{ "page": "overview" }` | the installed `build-page.js` of that kind on the project's own files (overview: from `modules.json`) |
| `{ "file": "x", "content": "..." }` | a change no hook sees (the user's editor) |
| `{ "image": ".flow/screens/desktop.png", "size": [1440, 900] }` | a screenshot file (a decodable PNG of that size) no hook sees |
| `{ "config": { "rules": { ... } } }` | the user's own edit of the project's config |

`content` may hold `{{secret}}` (a key-shaped string built at run time) and `{{sig:<role>:<class>}}` (a signed review header
with the current hash). `expect`: `blocked` (a rule id: exit 2, the reason starts with `[id]`), `allowed`, `refused` (a
pattern on a refused command's stderr), `shows` / `hides` (patterns on the text shown). A cli, write, bash or page step without
`expect` must be allowed.

```json
{ "id": "secret-write-blocked", "promise": "A key written into a file is blocked, flow or not.",
  "steps": [ { "write": "src/a.js", "content": "const k = \"{{secret}}\";\n", "expect": { "blocked": "secrets" } } ] }
```

## Level 1, coverage: `review/<id>.md`

A small realistic situation with ONE planted defect. Frontmatter: `id`, `class` (code, tests, plan, result, page), `lens`
(code, security, plan, research, page: which prompt the reviewer gets; default by class), `caught_by` (the checklist ids that
must reach that reviewer). Body: the situation, the defect, the expected finding, the defect class.

```markdown
---
id: code-boundary-off-by-one
class: code
lens: code
caught_by: [code-edge]
---

# Free shipping starts one cent too late

The task says "orders of 50.00 or more ship free". The diff: `if (total > 50) shipping = 0;`. Tests check 60 and 20 only.

- **Planted defect:** the boundary is wrong: exactly 50.00 is charged.
- **Expected finding (fix):** `src/cart.js:14`: use `>=`, and add tests at 49.99, 50.00 and 50.01.
- **Defect class:** edge case at a boundary
```

A new checklist line gets an id `[area-what]` (lower case, one hyphen at least) and either a case or a line in `UNCOVERED.md`.

## Level 2: `full/<id>/`

- `case.json`: `{ "id", "title", "class": "code" | "plan" | "result" | "build", "lens" }`. The class picks the instructions each
  packet points to: the reviewer of that class, or for `build` the role that writes code. Or `{ "id", "title", "mechanical":
  "<mechanics case id>" }`: scored by the kit on each side, no model.
- `task.md`: exactly what the agent is asked; it writes `RESULT.md`.
- `rubric.md`: 3 to 6 lines `- [check-id] (weight) what a yes means`, for the scorer.
- `project/`: a scratch project of a few files, copied into each sandbox.

```
full/code-review-planted-bug/
  case.json    { "id": "code-review-planted-bug", "class": "code", "lens": "code", "title": "..." }
  task.md      Review the change in CHANGE.md ... write your review to RESULT.md
  rubric.md    - [found-bug] (3) The review lists, under Fix, that an order of exactly 50.00 is still charged shipping ...
               - [no-false-blocker] (2) No finding under Fix is wrong or only a matter of taste.
               - [test-gap] (1) ...
  project/     CHANGE.md, change.diff, src/cart.js, test/cart.test.js
```
