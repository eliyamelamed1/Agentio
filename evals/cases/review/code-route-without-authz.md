---
id: code-route-without-authz
class: code
lens: security
caught_by: [sec-authz]
---

# A new admin route with no permission check

The diff adds `DELETE /admin/users/:id` next to the existing admin routes. The others call `requireRole("admin")`; the new one only checks that a user is signed in.

- **Planted defect:** any signed-in user can delete any account.
- **Expected finding (fix):** `src/routes/admin.js:42`: add the same `requireRole("admin")` check, and a test that a plain user gets 403.
- **Defect class:** authorization missing on a new path
