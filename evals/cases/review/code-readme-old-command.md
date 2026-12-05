---
id: code-readme-old-command
class: code
lens: code
caught_by: [code-stale-docs]
---

# A renamed command the README still names

The diff renames the script `npm run seed` to `npm run db:seed` in `package.json` and in the CI file. `README.md` still says, under "Getting started": "run `npm run seed` to load the sample data".

- **Planted defect:** the change made a doc stale: a new developer follows the README and gets "missing script: seed".
- **Expected finding (fix):** `README.md:23`: say `npm run db:seed`.
- **Defect class:** docs made stale by a change
