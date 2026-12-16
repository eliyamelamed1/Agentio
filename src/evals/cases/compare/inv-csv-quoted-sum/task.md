Bug: `sumColumn(csv, name)` in `sum.js` gives a wrong total, or throws, when a field is quoted. CSV files from our export quote a
field that holds a comma (`"Smith, Ann",12`) and write a quote inside a quoted field twice (`"say ""hi""",3`). Lines end with `\n`
or `\r\n`. Make `sumColumn` read those files right. The column is found by its header name, which may itself be quoted. A blank
last line is fine; a value in the column that is not a number still throws an Error naming its line number.
