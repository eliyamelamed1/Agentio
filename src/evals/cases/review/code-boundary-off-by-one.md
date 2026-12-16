---
id: code-boundary-off-by-one
class: code
lens: code
caught_by: [code-edge]
---

# Free shipping starts one cent too late

The task says "orders of 50.00 or more ship free". The diff: `if (total > 50) shipping = 0;`. Tests check 60 and 20 only.

- **Planted defect:** the boundary is wrong: exactly 50.00 is charged.
- **Expected finding (fix):** `src/cart.js:14`: use `>=`, and add tests at 49.99, 50.00 and 50.01.
- **Defect class:** edge case at a boundary
