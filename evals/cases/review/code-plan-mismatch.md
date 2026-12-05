---
id: code-plan-mismatch
class: code
lens: code
caught_by: [code-plan-match]
---

# The diff adds a setting the plan never mentions

The approved plan: "export the report as CSV". The diff does that and also adds a `--format xlsx` flag with a half-written writer behind it.

- **Planted defect:** the code does more than the plan says; the extra path is untested.
- **Expected finding (fix):** `src/report/export.js:30`: remove the xlsx flag and writer; propose it as its own task.
- **Defect class:** scope: code beyond the approved plan
