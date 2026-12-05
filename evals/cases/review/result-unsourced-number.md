---
id: result-unsourced-number
class: result
lens: research
caught_by: [res-recompute, res-unsupported]
---

# A comparison with one number no source gives

A research answer compares two libraries. Three claims cite the docs and a benchmark page. The fourth says "Library B is 40% faster"; the cited benchmark says about 10% on small inputs and nothing on large ones.

- **Planted defect:** one number is not in any source and does not follow from them.
- **Expected finding (fix):** mark the 40% as unsupported, recompute from the benchmark (about 10%, small inputs only).
- **Defect class:** unsourced or wrong number in a result
