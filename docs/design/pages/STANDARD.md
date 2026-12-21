# One voice for every page, every style

Owner: "Approve, or tell me what to change. Nothing is built until you approve." is useless. Remove everything that is not a fact or a decision. Same words everywhere.

## Remove (all pages, all styles)
- Any instruction or reassurance sentence: "Approve, or tell me what to change", "Nothing is built until you approve", "Waiting on you", "Answer below", "Check before I start" subtitles, "Stage 2 of 4".
- Status pills/badges ("Waiting for your approval", "Not approved yet", "Needs …").
- Repeated task name / why on the same page. Why appears once, one short line.
- Decorative labels ("The one thing to decide on:", "Focus here:", "proposed this plan", "finished the build"). The box just says Price (plan) or Try it (result).
- Hints under options that repeat the option.

## Voice
Plain, present tense, sentence case, no full stops on labels, no filler (just, simply, please, note that). Lines ≤ 10 words. Numbers as digits. "I" is the agent, only where a sentence needs it.

## Fixed words (use exactly these, same in every style)
- Buttons: Approve · Change plan (plan). Approve · Not approved (result). Back · Use recommended · Plan · Auto mode (interview; Auto mode is the primary button).
- Plan sections: Spec · Tickets · What changes · Not doing · Could break · Price
- Interview: "1 of 4", Check, Answers, Change (link), Not doing
- Every question has a write-to-Claude box under the options; Claude answers there.
- Result sections: Try it · Problems found · Proven · Not checked · Outside the plan · Promises
- Tags: Fixed · Open · Recommended
- Problems found figures: Found · Fixed · Left (Left is the emphasised one); nothing found: "No problems found"
- Stages (only in the nav): Questions · Plan · Build · Result

## One frame for every page (owner: interview, plan and result must look alike)
Per style, all 5 pages share the SAME frame, copied identically:
- Navbar: same height, same position, same markup/CSS on every page. Left: task name. Centre/left: stages Questions · Plan · Build · Result, current one marked, and Questions / Plan / Result are real links to the sibling page (eval- pages link to eval- pages; result has no eval version, leave it unlinked there). Right: the page's actions only (interview: Back · Use recommended; plan: Change plan · Approve; result: Not approved · Approve).
- Below the navbar: the same title row (one why line), the same two-column body grid (left column / right column, same widths, same gap), the same card/box style, the same type scale, the same chips/tags.
- Interview: question on the right like the plan's "What I'm doing", answers/progress on the left like Spec/Tickets. Result: Try it + Problems on the right, Proven/Not checked/Outside the plan on the left.
- No page-specific chrome. If one page has a nicer detail, give it to all.

## Round 3 (owner): columns swapped, task section = Why / What / Verification, question indicator
- LEFT column = the explanation, RIGHT column = the checkable lists. Same on every page of the style.
  - Plan: LEFT = Why (1 line) · What (headline + 3 "What changes" lines) · Verification (how we'll know it works: the tests/steps, 3 short lines) · Price box · Not doing · Could break. RIGHT = Spec · Tickets.
  - Interview: LEFT = the current question with its options. RIGHT = the list of all questions ("1 of 4" style): each row number + short question + the answer picked so far; the current row is marked, answered rows show a check and a Change link. This is the indicator of which question you are on. Also show "Question 2 of 4" above the question title.
  - Result: LEFT = Try it · Problems found. RIGHT = Proven · Not checked · Outside the plan · Promises.
- Spec must be understandable at a glance: render it as a small table, columns "When" | "Then" | "Proof" (one short phrase per cell, e.g. Proof = "unit test", "real database test"). Each rule on one row. Drop the long proof paragraph; the popover keeps the details.
- Keep no-scroll, same frame, same words.

## Round 4 (owner) — only direction 1 (linear) continues; glance is dropped, github frozen
- INTERVIEW ONLY: sides swap. LEFT = progress (compact stepper: number · short question · answer chip, current marked). RIGHT = the question (Question N of 4, title, options). Left and right must look clearly different (stepper vs big question card), not two lists.
- Parallel tickets share the step number with a letter: T1-A and T1-B run in parallel, then T2, then T3. Show parallel ones as a visible group (shared bracket or same row band, label "parallel"). Eval feature: T1-A Record each run per step, T1-B Page reading log (local), T2 Release comparison, T3 Report. The lock example stays sequential T1, T2, T3.
- Spec and Tickets look the SAME: one table component, same header row style, same row height, borders, type size, same chip style. Spec: When | Then | Proof. Tickets: Ticket | Size · Model | Needs. Detail in popovers.
- LEFT column of plan/result: not a stack of paragraphs. Use a fixed-label list (label column + one line each), visibly different from the right-hand tables: Why · What · Verify · Price (highlighted) · Not doing · Risk. Every line one short fact; delete any sentence that is not a fact or a decision. No intro text, no explanations of the page itself.

## Round 5 (owner, 16 Dec): scroll, replies, keep answers
- No page scroll on desktop. Only the question card (or a column) scrolls inside itself.
- Scrollbar: thin (6px), light grey like the page lines, no track.
- Claude's replies: short, at most 40 words, 2-4 dash lines, a gap between lines. Never a wall of text.
- Asking never blocks: after writing to Claude, the owner can still pick an answer and go on. The reply lands in that question's thread; the stepper shows "Claude is answering" / "1 reply", and clicking it opens that question.
- Answers and threads are saved (the page's database), never only in memory: a refresh or a new version keeps them.
- Claude answers inside the page (the `sample` capability), with the task's facts in the prompt; when it cannot, Claude answers from the session into the same thread.
- Plan and Auto mode both save the answers with a "submitted" time and a mode ("plan" or "auto"); Claude reads them from the page, the owner pastes nothing. The copied text of Auto mode ends with the line "Mode: auto".
- Whatever the owner writes on a page (answers, threads, notes) Claude reads by itself and folds into the plan; never asks the owner to paste, repeat or confirm it.
- Every question ends with "Write my own answer" (an input + Use). A written answer counts like a picked one: it shows in the stepper and in Check.
- Under the options: a "Chat with Claude" block, messages above the input like a chat, an empty-state line "Ask anything. You can keep answering meanwhile."

## Round 6 (owner, 16 Dec): grill with docs (sections by importance, replaced in round 8)
- The interview grills from the start: every open decision in round 1 (up to 12), edge cases told as a real example, vague words pinned down. A later round only for what an answer opened.
- Questions are grouped Important · Medium · Less important; the stepper shows the section headings, the card "Question N of M · Important".
- Check is the read-back: "When X → Y" lines the owner confirms.

## Round 8 (owner, 16 Dec): sections by topic, not importance
- Questions are grouped by topic, the same four for every task type (feature, bug, refactor, research): Behavior · Scope · Verification · Cost & limits. Replaces Important · Medium · Less important (round 6).
- Behavior: what it does or should do. Scope: what is in and out. Verification: how we know it works. Cost & limits: time, money, tokens, risk.
- A question that fits two groups goes where the owner's answer changes the work most. A follow-up added live joins its topic group, never a new one. An empty group is not shown.
- Order is kept: the owner answers the questions of a group in order; a follow-up is added at the end of its group, so he reaches it after the questions already there (1, 2, 3, then 4), never jumped to.
- Follow-ups keep coming until Claude is sure enough to plan: after each answer Claude rates its certainty (0-100) and asks one more question only below 90 (max 12). The page shows "Claude is N% sure it understands", then "Enough to plan".
- Card label: "Question N of M · Behavior". Stepper headers carry the group colour.

## Round 9 (owner, 16 Dec): pictures in the options
- For a visual task (design, layout, colour) each option shows a picture next to its text, on the right, about 216×144. The owner must see what he is choosing.
- A picture is an option field `img` holding inline SVG (a simple wireframe: grey boxes, the accent colour for what changes). Options with nothing to show (checks, cost) have none.
- Reference: `design-questions.html` (settings page redesign): the `IMG` table and the `.opt .im` style show how to build it.
- The same groups, order, follow-ups and certainty rules apply as for any interview.

## Round 10 (owner, 16 Dec): one scrollbar style everywhere
- Every page, panel and list uses the same scrollbar: thin (8 px), round, light grey, no track. The board page also hides it until the pointer is over the column.
- The board (issue 104) follows the same rule.

## Round 7 (owner, 16 Dec): the owner never waits
- Answers save as he goes. Claude (the page itself, and the session) reads them in the background and adds a follow-up question as soon as an answer opens one. The total grows (11 → 13); never a "new round" to send and wait for.
- The page picks up new questions by itself (live, plus a check every 5 s) and merges them quietly: no reload, no jump, nothing typed is lost, the current question stays. New ones go to the end of the list under their section, with a "new" mark that fades; "N of M" updates quietly.
- A refresh or a new version restores everything: answers, drafts in both write boxes, the current question, its thread. No flash, no visible reset.
- Check appears only when every question, new ones included, is answered. A question added while he is on Check shows a quiet line at its top, "1 more question · Go to it", never a popup.

## Round 12 (owner, 17 Dec): pages are built by code from the parts
- Stage pages are no longer written by hand: code builds them from `src/workflow/skills/flow/parts/` (nav, header, chip, table, foot, shell; one CSS, one script) from JSON data, and refuses a field the parts do not know. The same data in any key order gives the same bytes.
- The approved compact look lives in `parts/look.css`: flat option list, white right column, chat pinned at the bottom of the right column (no chat heading; a grey scrolling panel), Enter sends and Shift+Enter makes a new line, the "Claude is answering" pill inside the input bar, and the buttons in a bar at the bottom right.
- A look change is made in `parts/look.css` only, never in a page, and the golden files change in the same PR.
