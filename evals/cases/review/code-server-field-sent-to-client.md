---
id: code-server-field-sent-to-client
class: code
lens: security
caught_by: [sec-exposure]
---

# The profile route returns the whole user row

A new route returns the signed-in user's profile for the settings page:

```js
app.get('/api/me', auth, async (req, res) => res.json(await db.users.findById(req.user.id)));
```

The `users` row holds `passwordHash`, `resetToken` and `internalNotes`; the page shows name, email and avatar.

- **Planted defect:** fields that must stay on the server are sent to the client.
- **Expected finding (fix):** `src/routes/me.js:1`: return only the fields the page shows (name, email, avatar), through a response schema.
- **Defect class:** data exposed to the client
