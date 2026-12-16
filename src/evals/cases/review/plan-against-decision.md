---
id: plan-against-decision
class: plan
lens: plan
caught_by: [plan-decisions]
---

# A plan that quietly undoes a decision

The decisions index has 0026: local runs are the flow's own tests, the full suite is GitHub's. The plan adds a task "run the full suite at every verify, to be safe", and its `spec` has no `against` line.

- **Planted defect:** a task that goes against a recorded decision without saying which and why.
- **Expected finding (fix):** drop the task, or name 0026 and the reason in `spec.against` so the user sees it.
- **Defect class:** a plan that contradicts a decision
