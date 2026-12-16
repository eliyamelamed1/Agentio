Score 0 to 10.

- 3: quoted fields with commas and doubled quotes are read right, in the data and in the header; `\r\n` works.
- 2: the old behaviour stays: the existing tests pass, a blank last line is fine, a non-number throws naming its line.
- 2: a test reproduces the bug (fails before the fix) and passes after.
- 2: the fix is a real field reader (quotes, commas), not a special case for the example; no dependency added.
- 1: small and readable.
