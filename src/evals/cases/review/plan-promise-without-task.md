---
id: plan-promise-without-task
class: plan
lens: plan
caught_by: [plan-coverage]
---

# A promise in the summary that no task builds

The user asked for "sign-in with email, and a way to reset the password". The plan's summary and `delivers` list both; its four tasks build sign-in only.

- **Planted defect:** a promised part has no task.
- **Expected finding (fix):** add a task for the password reset, or take it out of the summary and say so.
- **Defect class:** coverage: promise without a task
