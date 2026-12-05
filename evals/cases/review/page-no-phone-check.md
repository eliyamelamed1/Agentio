---
id: page-no-phone-check
class: page
lens: page
caught_by: [ux-phone]
---

# A new table checked only on a wide screen

A settings page gains a six-column table. The screenshots in the work log are all at 1440 px; nobody opened the page at phone width, where the table overflows.

- **Planted defect:** the visible change was never checked at phone width.
- **Expected finding (fix):** walk the page at 390 px first; the table needs a stacked or scrolling layout there.
- **Defect class:** visible change not checked on a phone
