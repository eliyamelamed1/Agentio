Build a small in-memory SQL query engine. Export `query` and `SqlError` from `src/index.ts`. Code goes in `src/`, tests in `test/`. No
packages: write it yourself.

`query(tables: Record<string, Row[]>, sql: string): Row[]` where `Row = Record<string, string | number | boolean | null>`. It never
changes `tables`. A problem in the query, or a rule below that says "error", throws a `SqlError` (a class that extends `Error`, with the
name `SqlError`).

**Tables.** The columns of a table are the keys of its rows in the order they first appear, over all its rows; a row without a key
reads as `null` for it. A table with no rows has no columns. A table that is not in `tables` is an error.

**The query.** Keywords are in any case; names (tables, columns, aliases) are case sensitive. A single `;` at the end is allowed.

```
SELECT [DISTINCT] item {, item}
FROM table [[AS] alias] { [INNER | LEFT [OUTER]] JOIN table [[AS] alias] ON expr }
[WHERE expr] [GROUP BY column {, column}] [HAVING expr]
[ORDER BY expr [ASC | DESC] {, ...}] [LIMIT n [OFFSET m]]
```

An `item` is `*` (every column of every table, in the order of FROM then each JOIN), `t.*` (every column of that table or alias),
or `expr [AS name]`. A table is named by its alias when it has one (then its own name is no longer usable). An `expr` that is not a
plain column (`a` or `t.a`) must have `AS name`, else it is an error. The output column of a plain column is named after the column
(without the table). Two output columns with the same name are an error (so `SELECT *` over two tables that share a column name is an
error). `n` and `m` are whole numbers written in the query.

**Expressions.** Numbers (`12`, `3.5`, `.5`), strings in single quotes (`'it''s'`), `NULL`, `TRUE`, `FALSE`, columns (`a`, `t.a`), and,
from the loosest to the tightest: `OR`; `AND`; `NOT`; comparisons `= <> != < <= > >=`, `x IS [NOT] NULL`, `x [NOT] LIKE p`, `x [NOT] IN (a, b, ...)`,
`x [NOT] BETWEEN a AND b`; `+ -`; `* / %`; prefix `-`; and parentheses and function calls.

- A column name that matches columns in two or more tables of the query, or in none, is an error (also when the tables are empty).
- Logic has three values: true, false and null (unknown). `NULL = NULL` is null, not true. `AND`/`OR`/`NOT` follow the usual truth tables
  (`false AND null` is false, `true OR null` is true, `NOT null` is null). `x IN (...)` is null when `x` is null; true when some item equals
  `x`; else null when some item is null; else false. `x BETWEEN a AND b` is `x >= a AND x <= b`. `NOT IN`, `NOT LIKE`, `NOT BETWEEN` are the
  `NOT` of those.
- Arithmetic is on numbers: a null operand gives null; an operand that is not a number is an error. `/` and `%` by zero give null (JavaScript
  `/` and `%` otherwise).
- A comparison of two non-null values of the same type (numbers, strings by UTF-16 code unit order, booleans with false < true) is as usual;
  of two different types it is an error. `LIKE` works on strings only (a null side gives null, another type is an error): `%` is any run of
  characters, `_` is one character, everything else is itself, case sensitive.
- `WHERE`, `ON` and `HAVING` keep the rows where the expression is **true**; a null or false drops the row; a value that is not a
  boolean or null is an error.
- Functions: `COUNT(*)`, `COUNT(x)` (rows where `x` is not null), `COUNT(DISTINCT x)`, `SUM(x)`, `AVG(x)` (numbers only; null when there is no non-null
  value), `MIN(x)`, `MAX(x)` (numbers, or strings, or booleans; null when there is no non-null value), and the others `COALESCE(a, b, ...)` (the first non-null,
  else null), `UPPER(s)`, `LOWER(s)`, `LENGTH(s)` (null for null, error for a non-string), `ABS(n)`. A wrong number of arguments or an unknown function
  is an error. Aggregates are not allowed in `WHERE`, `ON` or `GROUP BY`, nor inside another aggregate (error).
- A query is **grouped** when it has `GROUP BY` or an aggregate anywhere in the select list, `HAVING` or `ORDER BY`. Without `GROUP BY`, all rows are one
  group, and there is **one output row even when no row is left** (`SELECT COUNT(*) AS n FROM t` gives `[{ n: 0 }]`). With `GROUP BY`, rows with equal keys are one group (nulls are equal to each other for this), and
  the groups come out in the order their first row appears. In a grouped query, a column outside an aggregate must be one of the `GROUP BY` columns (error otherwise).
  `HAVING` is evaluated per group and may use aggregates.
- `JOIN ... ON expr`: the rows of the left side, in order, each paired with each row of the right table, in order, for which `expr` is true.
  `LEFT JOIN` also keeps a left row that has no pair, with all the right columns null. `ON` may mention only the tables joined so far.
- `DISTINCT` removes the output rows equal to an earlier one (null equals null), keeping the first, before `ORDER BY` and `LIMIT`.
- `ORDER BY`: a key may be an output name (an alias, or a plain column's name that is in the select list) or any expression on the source
  rows (on the group, in a grouped query). With `DISTINCT` only output names are allowed (error otherwise). `ASC` is the default. Nulls are the
  smallest value: first when ascending, last when descending. The sort is stable. Keys of two different types in one `ORDER BY` key are an error.
- `LIMIT`/`OFFSET` are applied last; an offset beyond the rows gives `[]`.

Values come back as they are (no rounding or conversion).

**Size.** An `INNER` or `LEFT JOIN` whose `ON` is `a = b` between a column of the left side and a column of the right table (possibly `AND`ed with other conditions)
must not compare every pair: two tables of 20,000 rows joined on a key must take a second or two at most. `GROUP BY` over 200,000 rows and `ORDER BY` on 200,000
rows must be quick too.
