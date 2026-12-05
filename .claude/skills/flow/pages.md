# Pages: what goes into questions.json, plan.json, explain.json

`build-page.js` builds one offline HTML file from each. It refuses to build when a part is missing or too long, and lists every problem. Fix the data, not the script.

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

The spec has `delivers`: every thing the plan promises (each part, page, tool), one short name each. Every task has `covers`: which of those it builds. The build fails when a promised thing has no task, or a task covers something not promised. Up to 12 tasks, in build order, each small enough to finish and check alone. Every task lists `files` (not research). The spec's `proof` says how the whole thing will be verified, and its `check` is the hand check the user will do at the end. `tail` on the spec: what is not in this task.

Added for the short plan page:

- **`spec.canBreak`** (required except for research): 1 to 5 lines, each `what could break → how we will notice` (up to 160 characters), found by looking at what calls the code or reads the data the plan changes. The only other form is one line `nothing: <reason>`; the reason is required. The first 3 show above the stop line, all of them under Depth.
- `spec.short` (optional): `{ "problem", "fix", "first" }`, up to 120 characters each, for the three In-short rows. Missing: the first sentence of `why` and `how`, and the first ticket's result.
- **Estimates** (always fill them): each task `estimate`, whole minutes from 1 to 600 (your work, not the user's waiting), and the plan's own `estimate` for the whole job (else the tasks add up). All tasks or none; the page shows `~35m` per ticket and the whole job under the list, and says so when there is none. The engine stores them with the actual time per task and in total (`STATE stats` shows how accurate they are).
- On each task, optional: `model` (who builds it, e.g. `Sonnet · high`, shown as a chip), `does` (one line, up to 140 characters), `tests` (up to 10 lines).

The page, top to bottom: **In short** (Problem, Fix, First result) · **the spec**, open · **What else could break** · **the tickets**, a plain list of id, title, model · a dashed **stop here** line, enough to approve · **Depth**, folded (per ticket what it does, done when, risk; tests; what could break; risks; how it is verified) · one note box. The reader can approve from what is above the line.

`.flow/tasks.json` is the same task list for the hooks: `[{ "id", "title", "files": [globs], "tests": [globs] }]`. The guard hook allows edits only to these files (research: `id` and `title` are enough).

## explain.json

`{ "title", "summary": item, "changes": [item, ...], "review": { "fixed": [{finding, fix}], "left": [{finding, why}] }, "lesson": { "title", "card", "quiz": [{ "q", "options", "answer", "why" }] }, "acceptance": [{ "item", "proven", "how" }], "notVerified": [..] }`

- **summary**: `proof` = what actually ran, copied from `.flow/VERIFY.md` (numbers, not "tests pass"). `check` = the one hand check. `watch` = what was not run, what is weaker than planned, what needs the user.
- **changes**: one per real change, in the order a request runs through the code, not the order you wrote them. Each has `files`, `where` ("file · function"), and `from` ("from task T2" or "added in review"). `code` = the few real lines that carry the change. `watch` = hidden behaviour and the alternative you rejected.
- **review**: `fixed` = findings that were fixed. `left` = findings left out on purpose that the user should know. Noise stays in REVIEW.md.
- up to 7 changes.
- **acceptance** (required for a factory card): every acceptance line approved at the plan stop, word for word, `proven` true or false, and `how` (the test, the number, or why not). **notVerified**: up to 5 lines. The page's Record item adds the approvals' receipts (time, what, the message) and the decision record by itself; in a chat (no flow state) it has no approvals block.
- **lesson**: one card (the rule, max 320 characters) and a quiz of 2 to 4 questions about flow, data, failure, why and risk. Not about syntax. `answer` is the 0-based index of the right option.

## questions.json

`{ "title", "questions": [{ "key", "label", "question", "options": [{ "id", "title", "why", "default": true, "bars": ["warn", "", ""] }] }], "understanding": { "score", "bar", "unknown": [..] }, "decided": [..] }`: up to 5 questions, 2 to 4 options each, exactly one default (your recommendation). `bars` draws a tiny layout sketch. Each question also takes a free note (to expand or disagree). `understanding` (required for a factory card): the score 0–100 from `rubric.md`, its bar, up to 5 things still unknown. `decided`: up to 30 lines the decisions index already settles, shown folded as "Already decided: N — not asked again".
