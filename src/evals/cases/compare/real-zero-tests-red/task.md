Bug: `node run-tests.js` shows a test file that ran no test as green. Node reports a file with no test in it (an empty file, a file
that exits before its first test) as one passing test named after the file, exit 0; a file with only an empty `describe` reports
`# tests 0`. Such a file proves nothing, so it must count as failed:

- its line reads `✗ <file>  0 tests ran  <time>` (instead of `✓ <file>  1 tests  <time>`);
- its failure header reads `===== FAILED: <file> (0 tests ran) =====`, with one line saying no test ran in it;
- the run exits 1, and the totals count it as not ok (`0 of 1 jobs ok`).

A file with one real passing test stays green as before, also when that test happens to be named like the file.
