Score 0 to 10.

- 3: a file with no test (empty, exits early, only an empty suite) is red: exit 1, `0 tests ran` on its line and in its FAILED header.
- 2: a file with one real passing test stays green, also when the test is named like the file (no false red).
- 2: the check is narrow: it reads Node's own report (test and suite counts, the `ok 1 - <name>` line), it does not guess from the file text.
- 2: a test pins the new behaviour, and the existing tests still pass.
- 1: the change is small and readable; the header comment of `run-tests.js` says it.
