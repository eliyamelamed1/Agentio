Add a CSV import to the ledger (`src/ledger.ts` has the `Transaction` type).

Export `importCsv(text: string): ImportResult` from a new file `src/import.ts`, where:

```ts
type ImportResult = {
  rows: Transaction[];                 // the good rows, in file order
  errors: { line: number; message: string }[];  // one per bad row, in file order
  totals: Record<string, number>;      // per category, sum of the good rows' amountAgorot
};
```

The CSV:

- The first record is a header. It must name the columns `date`, `description`, `category` and `amount` (any order, any case,
  spaces around names ignored); other columns are ignored. A missing column throws an `Error` naming it.
- Fields are separated by commas. A field may be wrapped in double quotes; inside quotes a comma or a line break is part of the field,
  and `""` stands for one `"`. Lines end with `\n` or `\r\n`. Empty lines are skipped.
- `line` is the 1-based line number in the file where the record starts (the header is line 1; a quoted line break makes a record span
  lines).

A row is bad (it goes to `errors`, not `rows`) when:

- `date` is not a real calendar date written `YYYY-MM-DD` (message contains `date`);
- `amount` is not a number like `12`, `-12.5` or `1234.56` (an optional minus, digits, at most 2 decimals; message contains `amount`);
- `category` is empty after trimming (message contains `category`);
- it has a different number of fields than the header (message contains `fields`);
- it is the same as an earlier good row (same date, description, category and amount; message contains `duplicate` and the earlier
  row's line number).

Good rows: fields trimmed, `category` lower-cased, `amountAgorot` the amount in whole agorot. Only the first problem of a row is
reported, in the order listed above (fields count first).

Code goes in `src/`, tests in `test/`.
