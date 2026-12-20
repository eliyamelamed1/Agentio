- Parsing (tokens, then a tree) is separate from evaluation; names are resolved and checked before any row is read (so an error
  appears also on an empty table).
- Three-valued logic lives in one place (truth tables for AND/OR/NOT, IN, BETWEEN, comparisons with null); WHERE/ON/HAVING keep only `true`.
- Joins on an equality use a hash index on the right table; the nested loop is only the fallback; left joins fill nulls for a lonely left row.
- Grouping is by a key built from the group columns (null is its own value), in order of first appearance; aggregates ignore nulls.
- ORDER BY is a stable sort with nulls smallest; DISTINCT happens before ORDER BY and LIMIT.
- Every rule of the task is tested, including each error class, and the large cases.
- Small, named functions; no function that does lexing, parsing and evaluating together.
