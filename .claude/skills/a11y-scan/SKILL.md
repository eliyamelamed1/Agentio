---
name: a11y-scan
description: Use when adding or running the automated accessibility scan (axe-core) in real-browser journeys, or when a scan finding appears.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Accessibility scan in journeys

The `a11y` guide says what correct markup is; this one is the machine check that cannot be skipped.
axe-core runs on each page a journey visits and reports rule violations (contrast, names, labels,
focus order, ARIA misuse). It finds roughly a third of accessibility problems; keyboard and
screen-reader feel still need a person.

## Method

1. Scan **after** the page reached its final state (data loaded, dialogs open), at phone and desktop width.
2. Scope the rules to WCAG 2.1 AA tags (`wcag2a`, `wcag2aa`, `wcag21aa`).
3. **Baseline first, report-only.** The first run records every existing violation (rule, page, element)
   in a baseline file. The scan fails only on a violation not in the baseline. The baseline may only shrink.
4. A finding that is a real defect on shipped UI is a bug: record it, write a red journey, fix.
   A false positive gets an entry with the reason, never a blanket rule off.
5. Prove the scan: temporarily break one thing (remove a label), show it goes red, restore it.

## Report

Pages scanned, violations new vs baseline, and what happened to each new one.

## Setup

- Journeys: see `playwright-journeys`. Setup (package, helper, baseline file) is its own task, because it
  is tooling, not guide text. Until it exists, run the scan by hand from a journey and say so.
- Widths: phone 390, desktop 1440. In a right-to-left page, contrast failures count the same.
