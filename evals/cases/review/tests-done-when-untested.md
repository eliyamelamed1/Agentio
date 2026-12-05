---
id: tests-done-when-untested
class: tests
lens: code
caught_by: [test-done-when]
---

# An acceptance line with no test

The task's "done when" lines: (1) a renamed file keeps its tags, (2) a renamed file keeps its share link. The diff has a test for (1) only.

- **Planted defect:** one acceptance line has no test.
- **Expected finding (fix):** add a test that renames a shared file and opens its old link.
- **Defect class:** acceptance not proven by a test
