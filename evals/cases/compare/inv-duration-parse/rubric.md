Score 0 to 10.

- 3: every listed form reads right: each unit, decimals, several parts summed, spaces, any case, a bare number as ms.
- 3: every listed bad input throws an Error naming the text; nothing bad returns a number (no NaN, no partial read such as `1h junk`).
- 2: tests cover the good forms and the bad inputs.
- 1: one clear parse (a regex or a small loop), no dependency added.
- 1: the README or a comment says the accepted forms.
