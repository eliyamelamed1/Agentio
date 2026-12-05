---
id: code-duplicated-logic
class: code
lens: code
caught_by: [code-dup]
---

# A second date formatter next to the shared one

The diff adds `formatDay(d)` in `src/report/view.js`, twelve lines that build `YYYY-MM-DD`. `src/common/dates.js` already exports `isoDay(d)`, used in nine places, which also handles time zones.

- **Planted defect:** duplicated logic; the copy ignores the time zone the shared one handles.
- **Expected finding (fix):** `src/report/view.js:10`: delete `formatDay`, import `isoDay` from `src/common/dates.js`.
- **Defect class:** reuse missed; duplicated logic drifts
