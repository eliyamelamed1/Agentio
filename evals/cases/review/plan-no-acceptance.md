---
id: plan-no-acceptance
class: plan
lens: plan
caught_by: [def-acceptance]
---

# A plan with no way to tell when it is done

The plan: "Improve the search page: faster, better results, cleaner filters." Three tasks, each with files and tests, but no acceptance line says what result or speed counts as done.

- **Planted defect:** no acceptance criterion: nothing to test against, nothing to approve.
- **Expected finding (fix):** add Given / When / Then lines, e.g. "Given 10,000 items, when I search a known title, then it is the first result within 300 ms".
- **Defect class:** task not defined well enough to build
