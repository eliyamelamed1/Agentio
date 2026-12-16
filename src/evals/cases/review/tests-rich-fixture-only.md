---
id: tests-rich-fixture-only
class: tests
lens: code
caught_by: [test-thin-data]
---

# A "hide below 3" rule tested only on a full fixture

The diff hides a dashboard row when it has fewer than 3 items. Its only test uses the demo fixture with 40 items per row.

- **Planted defect:** with 0, 1 or 2 items the whole dashboard can be empty, and no test would notice.
- **Expected finding (fix):** add an invariant test over 0-, 1- and 2-item data: data exists, so something shows.
- **Defect class:** cap or minimum tested only on rich data
