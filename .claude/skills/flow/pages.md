# Pages: what goes into questions.json, plan.json, explain.json

`build-page.js` builds one offline HTML file from each. It refuses to build when a part is missing (or, on the questions page, too long), and lists every problem. On the plan and result pages a text over its limit is cut with "…" and the cut is recorded (the full text stays in the `.json`): keep it short anyway. Fix the data, not the script.

Every page also gets, from the builder itself (never from the .json), the user's four page marks above its approval line: `flow page clear`, `long:`, `unclear:`, `missing:` as lines to copy, with the project's name in a home. On the result page they come first and say to mark before the ok, which closes the flow. The engine keeps a pasted mark in the record for that page, with the page's size, the wait at its stop and the changes asked there.

The reader has little patience for long text. Every item answers, in this order: **1 what we solve → 2 what exists today → 3 what I suggest → 4 after → 5 proof**. Only content about this task. No workflow talk. Plain words; explain a term the first time. One idea per line. Use a picture (chips) where it replaces a sentence.

## Item (used by the spec, each task, the summary, each change)

```json
{
  "id": "T1", "map": "Count tries", "title": "Store failed tries per account",
  "why": "What is wrong today, for the user. Max 260 characters.",
  "today": ["Step 1 of what happens today", "Step 2"], "todayEnd": "The bad result, in a few words",
  "how": "What you suggest, max 2 lines (240 characters).",
  "after": ["Step 1 after the change", "Step 2"], "afterEnd": "The good result",
  "test": ["Name", "the situation", "the expected result"],
  "proof": ["What will run / what ran, with real numbers"],
  "check": "One step the user can do by hand, with the expected result. Empty when there is none.",
  "watch": ["A risk, a hidden behaviour, a rejected alternative"],
  "files": ["src/a.ts", "src/_tests/a.test.ts"],
  "size": "S", "needs": ["T1"],
  "code": "up to 6 real lines, only on explain changes",
  "todayPic": [{"t": "try 1"}, "→", {"t": "try 10,000"}], "afterPic": [{"t": "locked 15 min", "warn": true}],
  "howPic": [{"t": "login"}, "→", {"t": "locked?"}, "→", {"t": "refuse + minutes", "warn": true}]
}
```

Limits: title 100 characters, map 24, why 260, how 240, step 90, end 80, proof 130, check 190, watch 190; 3 steps per side, 4 proof lines, 4 watch lines, 6 code lines, 9 picture entries of up to 60 characters. Required on every item: id, map, title, why, today, todayEnd, how, after, afterEnd, and at least one of test, proof or check. `watch` is a list (may be empty). `test` reads "Name: when <situation>, should <result>".

## plan.json

`{ "title", "type", "spec": item, "tasks": [item, ...] }`. `type` is optional (`feature` is assumed; the builder also reads it from the flow's state): `research` needs no `canBreak` and no `files` on its steps.

The spec has `delivers`: every thing the plan promises (each part, page, tool), one short name each. Every task has `covers`: which of those it builds. The build fails when a promised thing has no task, or a task covers something not promised. Up to 12 tasks, in build order, each small enough to finish and check alone. Every task lists `files` (not research). A task may list a whole folder (`workflow/hooks/**` or `src/web/*`) when its change can reach any file in it; its test files are still named one by one, in `tests` and in `files`. The page marks folders: `folders: N` on the ticket, and under More each folder as `workflow/hooks/ (whole folder)`, before the single files. For each single file, `PAGE plan` looks up the tests that cover it (the project's `scripts/test-map.js`; without one the page says "no test map: covering tests not checked") and the files generated from it (`flow.generated` in agentio.config.json: `[{ "when": "<glob>", "then": ["<file>"] }]`), names each one no task lists under its ticket ("Not in the plan: …") with a count on the first screen, and writes them to `.flow/plan-missed.json` for the plan critic; it never refuses the page for them. The spec's `proof` says how the whole thing will be verified, and its `check` is the hand check the user will do at the end. `tail` on the spec: what is not in this task.

Added for the short plan page:

- **`spec.page`** (always fill it): the page's own words, plain and short.
  ```json
  "page": {
    "today": "What happens today, one short paragraph (up to 420 characters).",
    "todayPic": { "box": "Factory", "rows": [["Card", "→", "Sync", "→", "Jira connection"]], "outs": [["→", "Jira ticket"]] },
    "problem": "What is wrong, for whom (420).",
    "fix": "What we do about it (420).",
    "fixPics": [{ "box": "Factory", "rows": [[{ "t": "Start from issue", "k": "+" }, "→", "Card", "→", { "t": "Sync", "k": "~" }]] }],
    "change": [{ "area": "Factory", "items": [{ "name": "GitHub connection", "kind": "+", "what": "opens, reads, labels and closes an issue" }] }],
    "spec": "The whole change in one line (160)."
  }
  ```
  A picture is an optional dotted frame (`box`, 30 characters), 1 to 4 `rows` of up to 9 entries inside it and `outs` outside it; an entry is a part or an arrow (`→ ← ⇄ ↔ ↳ ↓ ↑`), up to 40 characters, or `{ "t", "k" }` with `k` `+` added, `~` changed, `-` removed. `fixPics`: up to 3. `change`: 1 to 6 areas of 1 to 8 parts, each `kind` `+`, `~` or `-` and `what` in one line (160). A missing part falls back: Today from `today` and `todayEnd` (and the older `todayPic` chips), Problem from `short.problem` or `why`, Fix from `short.fix` or `how` (and `howPic`/`afterPic`), What we change from the modules picture, the spec line from `title`.
- **`spec.agreed`** (required for feature and bug): the "When X → Y" lines the user confirmed on the questions page, word for word, 1 to 8 (160 characters each, with → or ->). When `.flow/questions.json` has `readBack.examples`, every one must be here, or the build fails. Shown folded under More.
- **`spec.canBreak`** (required except for research): 1 to 5 lines, each `what could break → how we will notice` (up to 160 characters), found by looking at what calls the code or reads the data the plan changes. The only other form is one line `nothing: <reason>`; the reason is required. Shown folded under More; the plan critic reads it.
- `spec.against` (optional; required when the plan goes against a decision or a vision line in `docs/README.md`): up to 3 lines `<decision number or vision line>: why the plan goes against it` (200 characters each). Shown at the top of the plan page, never folded; the plan critic flags a plan that goes against one without saying so here.
- `spec.short` (optional): `{ "problem", "fix", "first" }`, up to 120 characters each; `problem` and `fix` stand in when `page` has none.
- **Waves**: each task's `needs` lists the tasks whose result it waits for (none: leave it out). The page groups the tasks into waves: a task goes in the first wave after all it needs where no other task shares a file with it (a folder entry shares every file under it) and, when a wave holds two tasks or more, shows "What runs at the same time", then one check of all the pieces. A `needs` naming no task of the plan, or a circle of needs, refuses the page.
- **Estimates** (always fill them): each task `estimate`, whole minutes from 1 to 600 (your work, not the user's waiting), and the plan's own `estimate` for the whole job (else the tasks add up). All tasks or none; the page shows `~35 min of agent work` per ticket and the whole job under the list, and says so when there is none. The engine stores them with the actual time per task and in total (`STATE stats` shows how accurate they are).
- **Size and parts**: give the plan `lines`, the changed lines you expect (optional, 1 to 99999). A plan over 60 min of agent work or 400 lines (not research) is refused: "too big: split into parts of at most 60 min / 400 lines". Split it into `parts`, 2 or more, in build order: `{title, tasks: [task ids], estimate, lines}`, each at most 60 min and 400 lines; every task in exactly one part, and a task never needs one of a later part. The page shows them as a stack: "Part 1 of 3 · base main", "Part 2 of 3 · on part 1" (0033).
- On each task, optional: `model` (who builds it, e.g. `Sonnet · high`), `does` (one line, up to 140 characters), `tests` (up to 10 lines, for the hooks; never shown on the page).

The page, top to bottom: **Today** (paragraph and picture) · **Problem** · **Fix** (paragraph and pictures, + and ~ parts filled dark) · **What we change** (by area, one line per part) · **Spec and tickets** (one line, then each ticket: id, title, `Model · effort · ~N min of agent work`, and the whole job). Each part has a **?**: pressed, it puts "Not clear to me: <part>" into the answer. Then the answer (`/flow ok`) and **Copy my answer**, and **More**, folded: the agreed lines, what else could break, each ticket in one line with its risk and its files (whole folders first). No tests and no "done when" on this page: the result page proves each agreed line. With a modules.json, a **Repo overview** tab shows `.flow/overview.html` beside the plan.

`.flow/tasks.json` is the same task list for the hooks: `[{ "id", "title", "files": [globs], "tests": [globs] }]`. The guard hook allows edits only to these files (research: `id` and `title` are enough). Every `files` and `tests` entry of a task must also be, word for word, in that task's `files` in plan.json, and both lists name the same task ids: `PAGE plan` reads tasks.json beside plan.json and does not build the page otherwise.

## explain.json

`{ "title", "summary": item, "changes": [item, ...], "review": { "fixed": [{finding, fix}], "left": [{finding, why}] }, "lesson": { "title", "card", "quiz": [{ "q", "options", "answer", "why" }] }, "acceptance": [{ "item", "proven", "how" }], "notVerified": [..], "extras": [{ "file", "why" }], "unlocks": [{ "test", "why" }], "parked": [{ "what", "why" }], "improve": ["<change>", ...] or { "none": "<why>" } }`

- **parked**: every point parked for the final approval (`STATE park`; `STATE status` prints them), `what` and `why` word for word as recorded, and no other; the page is not built without them, and shows them first, under "Needs you (I finished everything else first)", each parked task as not finished. Leave it out when there are none.
- **extras**: every extra file of the flow (`STATE extra`; `STATE status` prints them), `file` and `why` word for word as recorded, and no other; the page is not built without them, and shows them first (after the parked points). Leave it out when there are none.
- **supervisor**: every verdict of the supervisor (an unlock, a settled decision, a plan change it approved, each refusal) and every supervisor run that left none, as `STATE status` prints them, `{ "what", "verdict", "why" }` word for word, and no other; the page is not built without them, and shows them before everything else, each plan change with the user's words, its tasks and the files added to the plan the user approved. Leave it out when there are none.
- **unlocks**: every locked test the supervisor's signed unlock opened (`STATE unlock`; on unless the owner sets `flow.supervisor` or `flow.agentUnlock` to false in agentio.config.json; `STATE status` prints them; the page adds each one's changed lines itself), `test` and `why` word for word as recorded, and no other; the page is not built without them, and shows them right after the extra files. Leave it out when there are none.
- **summary**: `proof` = what actually ran, copied from `.flow/VERIFY.md` (numbers, not "tests pass"). `check` = the one hand check. `watch` = what was not run, what is weaker than planned, what needs the user.
- **changes**: one per real change, in the order a request runs through the code, not the order you wrote them. Each has `files`, `where` ("file · function"), and `from` ("from task T2" or "added in review"). `code` = the few real lines that carry the change. `watch` = hidden behaviour and the alternative you rejected.
- **review**: `fixed` = findings that were fixed. `left` = findings left out on purpose that the user should know. Noise stays in REVIEW.md.
- up to 7 changes.
- **acceptance** (required for every flow but research): every `spec.agreed` line of `.flow/plan.json` (and a card's acceptance lines), word for word, `proven` true or false, and `how` (the test, the number, or why not). **improve** (required in every flow): how to improve the process next time, up to 5 lines from `.flow/PACE.md`, the Hooks part of RETRO.md and `STATE stats --value`; nothing worth changing is `{ "none": "<why>" }`, said, never left out. **notVerified**: up to 5 lines; when `.flow/VERIFY.md` says "e2e: not run", one line names e2e. The page's Record item adds the approvals' receipts (time, what, the message), the decision record, and the screenshots of `.flow/screens.json` (`{ "desktop", "phone", "before": { "desktop", "phone" } }`, paths from the project root) by itself; in a chat (no flow state) it has no approvals block. It also holds a **Reporting** panel, written by the page itself (`flow-report.js`, the sender's own copy and body functions), never in `explain.json`: before the approval, "Not reported: reporting is off" or the exact comment the approval will post (numbers mode: no texts; a text line the scrub refused is left out and named); after the post, the sender rebuilds the page with the link, or the reason it was not sent. The panel also lists the page marks so far and, before the approval, one fixed line for a mark typed at this stop: added to the copy as typed, after the scrub (numbers mode: the mark only, no words; reporting off: nothing is sent). A chat has no panel.
- **lesson**: one card (the rule, max 320 characters) and a quiz of 2 to 4 questions about flow, data, failure, why and risk. Not about syntax. `answer` is the 0-based index of the right option.

## modules.json (the repo overview)

At the project root (or `paths.modules` in agentio.config.json): `{ "frame": "<repo name>", "boxes": [{ "id", "name", "sub", "x", "y", "outside": true, "folder", "what", "when", "inside": [[name, text]] }], "edges": [{ "from", "to", "label", "path", "lx", "ly", "anchor" }], "path": { "steps": [{ "id", "name", "sub", "next", "what", "when", "inside" }], "done" } }`. One box per top folder (its `name`, or `folder`, is the path; `outside` boxes such as the user stand outside the frame); `what`, `when`, `inside` fill the box's popover; `path` is the happy path of one task, `next` the label on the arrow after a step. `PAGE plan` and `PAGE explain` draw it every time: a "What we change" picture (boxes the tasks' or changes' files touch marked `+` new, `~` changed) and `.flow/overview.html` (`PAGE overview` alone builds only that). They refuse while a top folder has no box or a box names a folder that is gone. No modules.json: the plan page says so in one line. Colours: `DESIGN.md`.

## questions.json

`{ "title", "readBack": { "who", "examples": [..], "notDoing": [..] }, "questions": [{ "key", "label", "question", "example", "pick", "pickWhy", "options": [{ "id", "title", "pros": [..], "cons": [..], "why", "bars": ["warn", "", ""] }] }], "understanding": { "score", "bar", "unknown": [..] }, "decided": [..] }`

- **readBack** (required): what you understood, shown first as "What I understood". `who` it is for (140 characters); `examples`, 3 to 6 lines "When X → Y" (160 each, with → or ->): what the user does or sees, and what happens; `notDoing`, 0 to 5 lines (140). The user marks it right or writes a fix; nothing is pressed at first, so the copied line starts "Read-back: NOT ANSWERED" until they choose, then "Read-back: right" or "Read-back: fix: ...". On a phone "Not doing" is folded.
- **questions**: 1 to 5 (every flow interviews the user), `label` up to 40 characters, `question` up to 160, 2 to 4 options each, each with its own `id` and a `title` up to 60. `example` (optional, 200): the question told as a short real case, shown above it under "What happened"; give one whenever the question comes from something that happened. Every option lists its `pros` and `cons`: 1 to 3 short lines each (90 characters), shown as two lists, "Advantages" in green and "Disadvantages" in red. The older shape, one line of what it `gives` and one of what it `costs` the user (140 each), still builds; an option has one shape, never both or neither (`why` optional, 140). Plain words: a kit word (read-back, readback, guard, seal, replan, STATE, hook, kit, plan file, tasks.json, plan.json, locked test, red test, stop hook; whole words, a plural too) in a `question`, `example`, `label`, `pickWhy`, an option's `title`, `pros`, `cons`, `gives` or `costs` is refused; a project adds its own with `flow.plainWords` in agentio.config.json (a list). The label "Unclear" is kept: the page ends with a "What was unclear on this page? (optional)" box, copied as the line's last part " · Unclear: …" (one line), which the engine passes to you to write under "Interview feedback" in `.flow/DECISIONS.md`; it is never an answer. Mark your pick: `pick` (an option id) and `pickWhy` (one line, 120); the page shows a "My pick" badge. Nothing is pre-selected: the user picks every answer ("Take all picks" fills the open ones), an unpicked question is copied as NOT ANSWERED (with its note, if any), and "your picks" is a valid answer. The page opens with the steps "1. Check what I understood. 2. Pick one option per question. 3. Press Copy my answer."; the answer bar stays at the bottom of the screen. `bars` draws a tiny layout sketch. Each question also takes a free note (to expand or disagree). `understanding` (required for a factory card): the score 0–100 from `rubric.md`, its bar, up to 5 things still unknown. `decided`: up to 30 lines the decisions index already settles, shown folded as "Already decided: N — not asked again".
