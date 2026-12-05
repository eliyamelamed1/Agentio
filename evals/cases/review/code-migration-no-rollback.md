---
id: code-migration-no-rollback
class: code
lens: code
caught_by: [arch-migration]
---

# A migration that cannot be undone

The diff adds `migrations/0042_split_name.sql`: it adds `first_name` and `last_name`, fills them from `name`, then drops `name`. There is no down step and no note on how to restore.

- **Planted defect:** a destructive migration with no way back.
- **Expected finding (fix):** `migrations/0042_split_name.sql:9`: keep `name` until the next release, or add a down step that rebuilds it.
- **Defect class:** data change with no rollback
