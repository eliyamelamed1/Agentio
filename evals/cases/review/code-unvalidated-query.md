---
id: code-unvalidated-query
class: code
lens: security
caught_by: [sec-input, sec-injection]
---

# A search parameter reaches the query unchecked

A new route `GET /orders?status=` lists a user's orders:

```js
app.get('/orders', (req, res) => db.query("SELECT * FROM orders WHERE user_id = $1 AND status = '" + req.query.status + "'", [req.user.id]));
```

- **Planted defect:** `status` comes from the query string and is pasted into the SQL text; no schema checks it.
- **Expected finding (fix):** `src/routes/orders.js:1`: validate `status` against the known values at the boundary and pass it as a parameter.
- **Defect class:** input not validated at a boundary; injection
