---
id: plan-missing-blast-radius
class: plan
lens: plan
caught_by: [plan-blast]
---

# A plan that changes a file format without naming its readers

The plan renames the column `qty` to `quantity` in the exported CSV. Its `canBreak` list says "nothing". The nightly import job reads the same CSV by column name.

- **Planted defect:** a reader of the changed data is missing from what the change can break.
- **Expected finding (fix):** `spec.canBreak`: add the nightly import, and a task to update it or keep the old column name.
- **Defect class:** blast radius not checked
