---
name: artifact-work
description: Use when building or changing one page, tool or dashboard made in a chat or kept as a single file (not a change in a code repo): real-browser checks on desktop and phone, light and dark.
applies: any task
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Working on an artifact

For pages and tools built in a chat or kept as a single file. The file you wrote is not the page a
person sees: look at the page.

## Before you change it

- Back up the current version before you replace it (a copy with the date, or a saved version). Never overwrite the only copy.
- Write a short test plan for the change: what must still work, what is new, what could break. Run it.
- Offer choices as clickable options inside the page, not as a chat question.
- Keep the existing design language. Build a new control from the page's existing components
  (a new filter is a dropdown like the dropdown already there), not from a new style.

## Checks, each on the real page

| Check | How |
|---|---|
| Open it | In a real browser, not only by reading the code |
| Desktop | Wide window (about 1440 px) |
| Phone | Narrow window (about 390 px), and touch-sized controls |
| Light | Light theme: contrast, borders, text on color |
| Dark | Dark theme: nothing invisible, no white flash, charts readable |
| Controls | Click every button, tab, filter and link with real clicks. Then try an empty state, a long text and bad input |
| Console | Read the console. An error or warning counts as a defect |

## Report

Say which checks you ran and which you could not (for example, no browser available). Show the
desktop view. Do not say "works" about a check you did not run.
