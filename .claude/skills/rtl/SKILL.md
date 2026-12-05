---
name: rtl
description: Use when reviewing or changing any screen, style or copy for a right-to-left language (Hebrew, Arabic, Persian): mirroring, mixed-direction text, numbers, icons, fonts.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Right-to-left (RTL) review checklist

For a product whose page is RTL by default, with words and numbers from other scripts appearing
inside RTL text. Check each screen at phone (390) and desktop (1440) width, from a screenshot,
against the approved design.

## Layout

- Logical CSS only: `margin-inline-start`, `padding-inline-end`, `inset-inline-start`, `text-align: start`,
  `border-start-start-radius`. A `left`/`right` in CSS is a bug unless the thing is truly physical.
- Prefer the longhand logical properties. Shorthands such as `margin-inline` and `margin-block` have
  weaker browser support; if you use one, check it renders in the oldest browser you support.
- Flex and grid follow `dir` on their own. Do not reverse a row with `flex-direction: row-reverse` to fake RTL.
- Transforms and translateX/animations: negate or use a variable tied to direction.

## Icons and images

- Mirror icons that show direction or progress (arrows, back/next, chevrons, send). Do not mirror
  logos, clocks, checkmarks, media play, numbers, photos or anything that shows the real world.
- Scroll and carousel start at the start edge, which is the right edge in RTL.

## Text

- Mixed runs: wrap a foreign-script term, number, URL or unit that sits next to punctuation in `<bdi>`, or set
  `dir="auto"` on user-written content (titles, comments), so punctuation does not jump sides.
- Prices, dates, phone numbers and version strings ("v2.10.3", "$19.99", "12/05") keep their order in a screenshot check; ranges and negative numbers are the usual breakers.
- Numerals follow the product copy (Western or script-specific digits). Keep one style per screen.
- Fonts: the main face must carry the script's glyphs; fallbacks must too, or the page falls to a default face mid-line.
- No text in images; no hard-coded direction in copy. All user-facing strings live in the copy module (see `code-style`).

## Report

Per screen: size checked, what mirrored correctly, what did not. Any mismatch with the approved design is a defect, not a note.
