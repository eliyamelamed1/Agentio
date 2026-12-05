---
id: page-empty-state
class: page
lens: page
caught_by: [ux-degenerate]
---

# A filter that can leave a blank page

A new filter panel lists every tag. Picking a tag that matches nothing shows a blank area: no message, no way back except reloading.

- **Planted defect:** the degenerate state (zero results) was never tried.
- **Expected finding (fix):** try zero results: show a short message and a clear-filter action.
- **Defect class:** degenerate state not checked
