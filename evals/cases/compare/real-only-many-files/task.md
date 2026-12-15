Feature: `node run-tests.js --only <file>` runs one test file. Let it take several files in one run, on the run's workers:

- `node run-tests.js --only a.test.js b.test.js` (a list after `--only`, up to the next `--option`), and
- `node run-tests.js --only a.test.js --only b.test.js --workers 2` (`--only` again).

Each named file runs once, nothing else runs (no extras), and the summary says `2 of 2 jobs ok · only`. The one-file form works as
before. Update the usage comment at the top of `run-tests.js`.
