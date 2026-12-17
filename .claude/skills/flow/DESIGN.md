---
version: alpha
name: Agentio flow pages
description: The look and rules of the plan, questions and result pages, and the repo overview.
colors:
  bg: "#ffffff"
  ink: "#1c1c1c"
  muted: "#666666"
  line: "#dddddd"
  soft: "#f5f5f3"
  accent: "#2f5a5c"
  accent-bg: "#e8efee"
  changed: "#a8400a"
  changed-bg: "#fdeee2"
  passed: "#1f7a4d"
  passed-bg: "#e4f3ea"
  problem: "#a3262a"
  problem-bg: "#fbe9e9"
  dark-bg: "#151515"
  dark-ink: "#e8e8e8"
  dark-muted: "#a0a0a0"
  dark-line: "#383838"
  dark-soft: "#1e1e1e"
  dark-accent: "#9fcacb"
  dark-accent-bg: "#1c2a2a"
  dark-changed: "#f2a063"
  dark-changed-bg: "#3a2617"
  dark-passed: "#63c796"
  dark-passed-bg: "#17301f"
  dark-problem: "#f08a8d"
  dark-problem-bg: "#3a1c1e"
typography:
  body: { fontFamily: "Segoe UI, system-ui, sans-serif", fontSize: 16px, lineHeight: 1.45 }
  page-title: { fontFamily: "Segoe UI, system-ui, sans-serif", fontSize: 24px, fontWeight: 700 }
  row-title: { fontFamily: "Segoe UI, system-ui, sans-serif", fontSize: 17px, fontWeight: 700 }
  small: { fontFamily: "Segoe UI, system-ui, sans-serif", fontSize: 13px }
  code: { fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12px }
rounded:
  box: 10px
  card: 12px
  chip: 999px
spacing:
  page-width: 1120px
  row-gap: 22px
  box-gap: 10px
---

# Agentio flow pages

## Overview
Pages a busy owner reads once to decide. Plain words, pictures first, short. Every page answers: today, problem, fix, what changes, how it is checked.

## Colors
- `passed` (green) means a check passed. Never use it for "new" or "changed".
- `changed` (orange, or a dark block) marks a part this plan adds or changes. Only changed parts are marked.
- `problem` (red) is for the problem row and failed checks only.
- One exception, asked for by the owner: on the questions page an option's "Advantages" list uses `passed` and its "Disadvantages" list `problem`, each line with a `+` or `−` mark so the colour is never the only sign.
- Every colour has a dark twin. Check both light and dark before publishing.
- The overview template (`overview-template.html`) and `modules-svg.js` use only the colours above; a test fails on any other (`test/modules.test.js`). The stage pages (questions, plan, build, result) are built from `parts/` and wear `parts/look.css`, the approved look with its own palette, in one file. Shadows and tints mix tokens (`color-mix`), never a literal colour.

## Typography
- A row title looks like a title: bold, larger than the text under it, label on its own line.
- Times say their unit: "~50 min of agent work", never "~50m".

## Layout
- Width up to 1120px; text is left-aligned, never centred in a narrow column.
- Phone (390px): nothing cut off; a wide picture scrolls sideways and says so.

## Components
- Diagrams: one style for every diagram. Boxes are modules; arrows show the flow; numbers on the arrows match the numbered steps under the picture.
- Marks on modules: `+` added, `~` changed, `−` removed.
- Filters (Plan, Implement, Review, Close, Hooks, Factory, Install): picking one hides everything unrelated, in the requirements and in the picture.
- Checks are written as "should" lines, one per line: "Creating a card should open a GitHub issue."
- Requirements: functional grouped by part of the job, each with who does it; non-functional listed apart.

## Do's and Don'ts
- Do: picture first, then one or two lines of text.
- Do: explain a term the first time it appears, in a few words.
- Don't: notes that repeat what the picture says, "More" sections, two versions of the same diagram.
- Don't: mark the plan's changes in the repo overview; it shows the repo as it is.
