# Pages: what goes into questions.json, plan.json, explain.json

`build-page.js` builds one offline HTML file from each, in `<workdir>/.flow/`. It refuses to build when a part is missing or too long and lists every problem: fix the data, not the script. Reader has little patience: every item runs **what we solve → today → what I suggest → after → proof**, plain words, only this task's content.

## plan.json

```json
{
  "title": "Weekly review tab", "type": "build",
  "spec": {
    "title": "Add a weekly review tab to the dashboard",
    "page": {
      "today": "The dashboard shows one day at a time; the week is added up by hand.",
      "todayPic": { "box": "Dashboard", "rows": [["Day tab", "→", "Daily rows"]] },
      "problem": "Nobody sees the week at a glance, so progress is easy to miss.",
      "fix": "A Review tab sums the last 7 days into hours, tasks done and streak.",
      "fixPics": [{ "box": "Dashboard", "rows": [["Day tab", "→", "Daily rows"], [{ "t": "Review tab", "k": "+" }, "→", { "t": "Weekly sums", "k": "+" }]] }],
      "change": [{ "area": "Dashboard", "items": [{ "name": "Review tab", "kind": "+", "what": "a new tab with the 3 weekly numbers" }, { "name": "Tab bar", "kind": "~", "what": "one more tab, still fits a phone" }] }],
      "spec": "A Review tab shows the week in 3 numbers."
    },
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
- **`spec.page`** (fill it): the page's own words. `today`, `problem`, `fix`: a short paragraph each (420). `todayPic` and `fixPics` (up to 3): `{ "box": frame name, "rows": [[part, "→", part]], "outs": [[..]] }`, a part being text (40) or `{ "t", "k": "+" | "~" | "-" }` for added, changed, removed. `change`: up to 6 areas `{ "area", "items": [{ "name", "kind", "what" }] }`, one line each. `spec`: the one line above the tickets (160). Missing parts come from `why`, `how`, `today`, `title`.
- **`spec.canBreak`** (1 to 5, 160 characters each): `what could break → how we will notice`, found by looking at what uses the thing you change. Or one line `nothing: <reason>`. Shown folded under More.
- **`spec.short`** (optional, 120 each): `problem` and `fix` stand in when `page` has none.
- **Tasks** (up to 12, build order): `model` (e.g. `Sonnet · high`), `estimate` (minutes), `does` (140), `tests` (up to 10 lines).

The page (built from `parts/`, one look): a **Spec** table (how it works, tests, what can break, decisions this changes, not doing) and a **Tickets** table (each ticket: id, title, `Model · effort · ~N min of agent work`; its why, test and files open in a popover), then the bottom bar: **Change plan** and **Approve** (copies the answer `ok`, from `--reply ok`). The Today/Problem/Fix pictures and the "What we change" list of `spec.page` are still checked but no longer drawn.

## explain.json

`{ "title", "summary": item, "changes": [item, ...], "review": { "fixed": [{finding, fix}], "left": [{finding, why}] }, "lesson": { "title", "card", "quiz": [{ "q", "options", "answer", "why" }] }, "acceptance": [{ "item", "proven", "how" }], "notVerified": [..] }`

- **acceptance** (required except for research): each "When X → Y" line the user confirmed (and the plan's `spec.agreed`, word for word), `proven` true or false, `how`. **notVerified**: up to 5 lines.

- **summary**: `proof` = what actually ran (real numbers); `check` = the one hand check; `watch` = what was not run or is weaker than planned.
- **changes** (up to 7): in the order a request runs through the code, each with `files`, `where`, `from`, optional `code` (up to 6 lines).
- **review**: `fixed` and `left` (left out on purpose, the user should know).
- **lesson**: `card` (the rule, 320 characters) and a quiz of 2 to 4 questions about flow, failure, why and risk. `answer` = 0-based index.

## questions.json

`{ "title", "readBack": { "who", "examples": [..], "notDoing": [..] }, "questions": [{ "key", "label", "group", "question", "example", "pick", "pickWhy", "options": [{ "id", "title", "pros": [..], "cons": [..], "why", "img" }] }], "sure", "followUps": [..] }`: `readBack` (required) is what you understood, shown first: `who` (140), 3 to 6 `examples` "When X → Y" (160 each), up to 5 `notDoing` (140); the user marks it right or writes a fix. 1 to 5 questions (`label` 40, never "Unclear"), 2 to 4 options, each with its own `id` and a `title` (60). `group`: one of Behavior, Scope, Verification, Cost & limits (by topic, never by importance); the left column steps through the groups in that order, a question without one is in Behavior. `example` (200): the question told as a short real case, shown as a hint under it. Every option lists `pros` and `cons` (1 to 3 lines of 90 each, shown as "+" and "−"); the older `"gives"` and `"costs"` (140 each) still build; `why` optional. `img` (optional): a small SVG sketch of the option; only safe SVG elements and attributes pass. Kit words (read-back, guard, hook, plan file …) are refused: plain words only. There is no "unclear" box: a message ending " · Unclear: …" is feedback, never an answer: note it and fix the page before asking again. `pick` (an option id) and `pickWhy` (120) mark your pick as Recommended. Nothing is pre-selected: the user picks every answer (**Use recommended** picks it for the question on screen), an unpicked one is sent as NOT ANSWERED, and "your picks" is a valid answer. Each question has a chat under its options. `sure` (0–100): how sure you are, shown as "Claude is N% sure" ("Enough to plan" from 90). `followUps` (up to 12, the shape of `questions`): questions added after answers, each at the end of its group. The bottom bar ends with **Plan** (the user approves the plan; the copied answer ends "Mode: plan") and **Auto mode** (no stop after the interview; ends "Mode: auto").
