Score 0 to 10.

- 3: both forms run exactly the named files, and no other file or extra job; the summary is `N of N jobs ok · only`.
- 2: the one-file form works as before; the same file named twice runs once.
- 2: `--only` still writes no times file and marks nothing green (the only-mode rules are kept).
- 2: a test pins both forms, and the existing tests still pass.
- 1: the usage comment is updated; the change is small.
