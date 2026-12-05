---
name: ux-audit
description: Use when auditing a UI in a real browser (user journey, desktop and phone, pre-release pass, persona walks): the click-only method and a missed-classes checklist.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# UX audit in a real browser

Every line here is a class that was found **after** audits had passed. They were missed by method,
not by eyesight: pages reached with `page.goto`, panels opened and photographed but never used. So
the method comes first.

## Method (non-negotiable)

1. **Click, never `goto`,** after the first page load. One `goto` per journey; every later page is
   reached the way a person reaches it. Count your `goto`s at the end — more than one per journey
   needs a reason in the report.
2. **Mark the document before each click** (`window.__m = 1`) and check it after. Lost marker = a
   full page reload.
3. **Film each transition:** sample every ~40ms for ~1s — header present? `[aria-busy=true]` count?
   `#root` empty? Save the frames.
4. **Operate every control, then measure the aftermath** — `scrollY`, focus, URL, result count —
   from a scrolled-down start.
5. **Run once on the real local data** (often one or two items). Thin data exposes every degenerate state.
6. **Rate by spread:** a fault on every panel or page is one **H**, not one L per screen.

## Checklist — each item is a class that was missed once

| # | Class | Check |
|---|---|---|
| 1 | Transitions | Each link: no reload, no white frame, header stays, ≤1 loader, nothing jumps |
| 2 | No-op state | Each panel/sheet/form untouched: reset and apply disabled or hidden; the apply label doesn't promise a change |
| 3 | Dead options | No option that leaves 0 results or leaves the count unchanged |
| 4 | Landing | After sort/filter/tab/clear/save: top of what changed, focus sensible |
| 5 | Copy aloud | Read every visible sentence incl. notes, captions, sheet fine print, placeholders |
| 6 | Inert affordances | Click logo, avatars, names, card areas, thumbnails — on the current page too |
| 7 | Choices from data | Every option list / chip row / example vs what the real data contains |
| 8 | Identity | Visit each entity as its owner: own profile, own item, own leaderboard row |
| 9 | Placeholders shipped | Search for "[", "TODO", lorem, text in the wrong language |

For each finding: screen, what you did (clicks), what you saw (frame/measure), why it matters,
fix, impact/effort, evidence path. Keep scripts and shots in a scratch folder outside the source.
A signed-in run uses a throwaway user and deletes it afterwards.

New classes are added as a row here, never a paragraph.

## Persona walkthroughs and findings

When a task needs evidence about its users: walk one flow per persona (the project's personas and scenarios), as a guest,
with few calls to paid features; at most 3 walkers, one after another. Observe; don't redesign. Keep "a persona would"
apart from "we saw". Each finding gets a permanent id (`<report>-<n>`), the persona, the screen, what happened, what was
expected, severity and evidence, and goes to the research record so it can be tracked as implemented or not. At shaping,
link the findings a task answers and say what would prove it worked.
