# Pages: what goes into questions.json, plan.json, explain.json

`build-page.js` builds one offline HTML file from each, in `<workdir>/.flow/`. It refuses to build when a part is missing or too long and lists every problem: fix the data, not the script. Reader has little patience: every item runs **what we solve → today → what I suggest → after → proof**, plain words, only this task's content.

## plan.json

```json
{
  "title": "Weekly review tab", "type": "build",
  "spec": {
    "title": "Add a weekly review tab to the dashboard",
    "short": { "problem": "No place to see the week at a glance", "fix": "A Review tab with 3 weekly numbers", "first": "T1: the tab opens empty" },
    "why": "The week is only visible day by day, so progress is easy to miss.",
    "today": ["Open the dashboard", "Add up the days by hand"], "todayEnd": "No weekly view",
    "how": "A Review tab that sums the last 7 days into hours, tasks done and streak.",
    "after": ["Open the Review tab", "See the 3 numbers"], "afterEnd": "The week in 5 seconds",
    "proof": ["Opened at 1280 and 390 px, light and dark; numbers checked against the data"],
    "check": "Open the tab: the hours match the sum of the daily rows",
    "watch": ["The week starts on Sunday, as the user said"],
    "tail": "Not in this task: charts, export.",
    "delivers": ["Review tab", "weekly numbers"],
    "canBreak": ["The tab bar wraps on a phone → check the 390 px screenshot", "Empty week divides by zero → test the empty case"]
  },
  "tasks": [{
    "id": "T1", "map": "Tab shell", "title": "Add the empty Review tab",
    "model": "Sonnet · high", "does": "Adds the tab and its empty panel.", "size": "S", "needs": [],
    "why": "Nothing to put numbers in yet.", "today": ["No Review tab"], "todayEnd": "No panel",
    "how": "Add the tab button and an empty panel to the page.", "after": ["The tab opens an empty panel"], "afterEnd": "A place for the numbers",
    "test": ["Tab opens", "the user clicks Review", "the panel shows"], "tests": ["Tab opens: when clicked, the panel shows."],
    "check": "", "watch": ["Keep the existing tab style"], "files": ["dashboard.html"], "covers": ["Review tab", "weekly numbers"]
  }]
}
```

Item fields (spec and each task): `id` (tasks only), `map` (24 characters), `title` (100), `why` (260), `today` and `after` (up to 3 steps of 90), `todayEnd` and `afterEnd` (80), `how` (240), at least one of `test` `["name", "when", "should"]`, `proof` (up to 4 lines of 130) or `check` (190), `watch` (up to 4 lines of 190, may be empty), `tail` (240, spec: what is not in this task), `todayPic`/`afterPic`/`howPic` (chips), `files`, `size`, `needs`.

- **`type`**: `build` (page, tool, document, design), `code` or `research`. `build` and `code` need `spec.canBreak`; `research` does not, and its tasks need no `files`.
- **`spec.delivers`**: everything the plan promises, one short name each. Every task has `covers` naming what it builds; the build fails on a promise no task covers.
- **`spec.canBreak`** (1 to 5, 160 characters each): `what could break → how we will notice`, found by looking at what uses the thing you change. Or one line `nothing: <reason>`. The first 3 show above the stop line.
- **`spec.short`** (optional, 120 each): the In-short rows `problem`, `fix`, `first`. Missing: taken from `why`, `how` and the first ticket.
- **Tasks** (up to 12, build order): `model` (the chip, e.g. `Sonnet · high`), `does` (140), `tests` (up to 10 lines).

The page: **In short** (3 rows) · the spec, open · **What else could break** · **tickets** (id, title, model) · a **stop here** line, enough to approve · **Depth**, folded · a note box. It tells the user to answer `ok` (from `--reply ok`) or paste a note.

## explain.json

`{ "title", "summary": item, "changes": [item, ...], "review": { "fixed": [{finding, fix}], "left": [{finding, why}] }, "lesson": { "title", "card", "quiz": [{ "q", "options", "answer", "why" }] }, "acceptance": [{ "item", "proven", "how" }], "notVerified": [..] }`

- **acceptance** (required except for research): each "When X → Y" line the user confirmed (and the plan's `spec.agreed`, word for word), `proven` true or false, `how`. **notVerified**: up to 5 lines.

- **summary**: `proof` = what actually ran (real numbers); `check` = the one hand check; `watch` = what was not run or is weaker than planned.
- **changes** (up to 7): in the order a request runs through the code, each with `files`, `where`, `from`, optional `code` (up to 6 lines).
- **review**: `fixed` and `left` (left out on purpose, the user should know).
- **lesson**: `card` (the rule, 320 characters) and a quiz of 2 to 4 questions about flow, failure, why and risk. `answer` = 0-based index.

## questions.json

`{ "title", "readBack": { "who", "examples": [..], "notDoing": [..] }, "questions": [{ "key", "label", "question", "options": [{ "id", "title", "why", "default": true, "bars": ["warn", "", ""] }] }] }`: `readBack` (required) is what you understood, shown first: `who` (140), 3 to 6 `examples` "When X → Y" (160 each), up to 5 `notDoing` (140); the user marks it right or writes a fix. Up to 5 questions (may be none), 2 to 4 options, exactly one default. `bars` draws a tiny layout sketch.
