Two editing commands are missing, and formulas need absolute references for the first one.

**Absolute references.** In a formula a reference may now carry `$` before its column, its row, or both: `$A1`, `A$1`, `$A$1`; also
in ranges (`$A$1:B2`). They name the same cell as without `$`; `precedents` still lists them without `$`.

**`copy(from: string, to: string): string[]`.** Gives the cell `to` the input of the cell `from`. In a formula, each reference moves
by the distance between the two cells (`to` minus `from`, in columns and rows), except the part that has a `$`, which stays. A moved
reference that would leave the grid makes the whole reference (for a range, the whole range) become the word `#REF`. Texts that are
not formulas are copied as they are. When `from` is empty, `to` is emptied. Returns what `set` returns. A bad `from` or `to` throws a
`RangeError`.

**`insertRow(at: number): string[]`.** Puts an empty row before row `at`: every cell in row `at` or below moves one row down, with its
input; in all formulas, a reference to row `at` or below (with or without `$`) now names the row one lower, and so does each end of a
range (a range that spans the new row grows by one row). A cell that would leave the grid (row 9999 in use) makes the call throw a
`RangeError` and change nothing, and so does an `at` that is not a whole number from 1 to 9999. Returns the references whose value is
different after the move than before it, cell by cell at the same reference, sorted by row, then by column.

Code goes in `src/`, tests in `test/`.
