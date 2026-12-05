---
id: code-missing-error-path
class: code
lens: code
caught_by: [code-errors]
---

# A failed request read as an empty list

`loadInvoices()` calls `fetch("/api/invoices")` and returns `(await res.json()).items || []`. It never checks `res.ok`; on a 500 the page shows "No invoices yet".

- **Planted defect:** a server error is shown to the user as an empty state.
- **Expected finding (fix):** `src/invoices/load.js:5`: check `res.ok`, throw, and show the error state with a retry.
- **Defect class:** error handling missing; failure looks like success
