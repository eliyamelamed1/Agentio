Build a spreadsheet engine on top of `src/types.ts` (it has `Value`, `CellError`, `ErrorCode` and `isError`). Export everything below
from `src/index.ts`. Code goes in `src/`, tests in `test/`. No packages: write it yourself.

**1. Cells.** Columns are `A`..`Z`, then `AA`..`ZZ` (702 columns); rows are `1`..`9999`. A reference is a column then a row (`B7`,
`zz9999`), in either case; the engine always gives it back in upper case. A reference outside the grid is not a cell.

**2. `createSheet(): Sheet`.** A sheet has:

- `set(ref: string, input: string): string[]` puts `input` in the cell. A `ref` that is not a cell throws a `RangeError` and changes
  nothing. What the input means: `''` empties the cell; text starting with `=` is a formula; text that, trimmed, is a decimal number
  (`12`, `-3.5`, `+.5`, `7.`) is that number; text that, trimmed and in any case, is `TRUE` or `FALSE` is that boolean; anything
  else is a string, kept exactly as given. Returns the references whose computed value changed because of this call (the cell itself
  included when its value changed), sorted by row, then by column. Two values are equal when they are the same type and the same value
  (two errors are equal when they have the same code).
- `get(ref: string): Value` is the computed value; an empty cell is `null`. A bad `ref` throws a `RangeError`.
- `input(ref: string): string | null` is the text last given to `set` for that cell, `null` for an empty cell.
- `precedents(ref: string): string[]` lists the cells and ranges the cell's formula names, in the order they first appear, each once,
  without `$`: `A1`, `B2:C5` (a range is written top-left:bottom-right). References outside the grid are left out. `[]` for a cell
  without a formula.
- `dependents(ref: string): string[]` lists every cell that depends on the cell, directly or through other cells, sorted by row, then
  by column, without the cell itself unless it is in a cycle.
- `toCSV(): string` and `loadCSV(text: string): void`, see 6.

**3. Formulas.** After the `=`: numbers (`12`, `3.5`, `.5`), strings in double quotes (`"a""b"` is `a"b`), `TRUE`, `FALSE`,
references, ranges `A1:B3` (any two corners, in any order), functions and these operators, from the loosest to the tightest:

1. `=  <>  <  <=  >  >=` (comparison; they chain to the left, giving a boolean)
2. `&` (text join)
3. `+  -`
4. `*  /`
5. `^` (to the power, **chains to the left**: `2^3^2` is `(2^3)^2` = 64)
6. prefix `-` and `+` (tighter than `^`: `-2^2` is 4, and `2^-1` is 0.5)

Parentheses group. Spaces between parts are ignored. A formula that does not parse (also a lone `=`, trailing junk, a `$`, an
unclosed string) gives the error `#PARSE`. An identifier that is not a cell and not followed by `(` gives `#NAME`; so does a call to a
function that is not listed below (its arguments are not evaluated). The word `#REF` on its own is allowed and evaluates to the error
`#REF`. A cell name outside the grid (`A0`, `A10000`) also gives `#REF`. A range used where a single value is needed gives `#VALUE`.

**Turning values into numbers** (`+ - * / ^`, unary signs and the number arguments of functions): a number stays; a boolean is 1 or 0;
an empty cell is 0; a string that, trimmed, is a decimal number is that number; any other string gives `#VALUE`. Division by 0 gives
`#DIV/0`. Any other arithmetic result that is not a finite number gives `#VALUE`.

**Turning values into text** (`&`, `LEN`, `UPPER`, `LOWER`, `CONCAT`): a string stays; an empty cell is `''`; a boolean is `TRUE` or
`FALSE`; a number is written with at most 12 significant digits and no trailing zeros (`0.1+0.2` is `0.3`, `1/4` is `0.25`, `1e21`
is `1e+21`: in JavaScript, `String(Number(n.toPrecision(12)))`).

**Comparing:** two numbers, two strings (without regard to case) or two booleans (`FALSE` < `TRUE`) compare directly. An empty cell
takes the type of the other side: 0, `''` or `FALSE`; two empty cells are equal. Any other pair gives `#VALUE`.

**Errors spread.** An operation with an error as an operand gives that error; with two, the left one (the order of evaluation is left
to right, arguments of a function from the first). A formula whose result is an empty cell (`=A1`, with A1 empty) is 0.

**Functions** (names in any case; a wrong number of arguments gives `#VALUE`):

- `SUM`, `MIN`, `MAX`, `AVERAGE` take 1 or more arguments, each a value or a range. In a range, only numbers count (strings, booleans
  and empty cells are skipped), but an error in a range is passed on (the first one, by row then column). A single value is turned
  into a number as above. With no numbers at all: `SUM` and `MIN` and `MAX` are 0; `AVERAGE` is `#DIV/0`.
- `COUNT` takes 1 or more arguments and counts the numbers: in ranges the number cells (errors and the rest are not counted, and
  never passed on); a single value counts when it is a number.
- `IF(test, a, b)` (`b` may be left out: then `FALSE`) evaluates only the branch it picks. `test` is a boolean, or a number (not
  0 is true), or empty (false); a string gives `#VALUE`.
- `AND`, `OR` take 1 or more arguments: booleans and numbers (not 0 is true), in ranges the booleans and numbers only; a single
  string gives `#VALUE`; a single empty value is `FALSE`. `NOT(x)`.
- `IFERROR(x, y)` is `y` when `x` is an error, else `x`. Only the one it needs is evaluated.
- `ABS(x)`, `ROUND(x, digits)`: rounds half away from zero on the decimal text of the number (`ROUND(1.005,2)` is 1.01, `ROUND(2.5,0)`
  is 3, `ROUND(-2.5,0)` is -3, `ROUND(1234,-2)` is 1200); `digits` loses its decimals (toward 0).
- `LEN(x)`, `UPPER(x)`, `LOWER(x)`, `CONCAT(a, b, ...)` on the text form; in `CONCAT` a range is joined cell by cell, row by row.

**4. Recalculation.** A change to a cell updates every cell that depends on it, and nothing else needs to be evaluated again.
A cell that is on a cycle (it depends on itself, directly or not; judged by the references written in the formulas, also in an
`IF` branch that is not taken) has the error `#CYCLE`; the cells that depend on it get the error by spreading. When the cycle is cut,
they all recover. A cell can depend on a range: it depends on every cell of the range, also those still empty.

**5. Size.** It must work with a column of 9,000 formulas where each one adds 1 to the one above it, and `SUM(A1:ZZ9999)` on a sheet
of a few cells must be quick; no recursion deep enough to overflow the stack.

**6. CSV.** `toCSV()` writes the computed values of the rectangle from A1 to the last used column and row (the largest column and
the largest row that hold a non-empty cell), one line per row (`\n`, no final newline), fields split by `,`. Empty cells and `null`
are empty fields, booleans `TRUE`/`FALSE`, numbers as in "text" above, errors by their code (`#REF`). A field with `,`, `"`, `\n` or `\r`
is put in double quotes with each `"` doubled. An empty sheet gives `''`. `loadCSV(text)` empties the sheet, then gives each field to
`set` as input (so a field `=A1+1` is a formula). It reads quotes as above, takes `\n` or `\r\n` between records, and ignores one
final line break. A field outside the grid throws a `RangeError` and leaves the sheet as it was.
