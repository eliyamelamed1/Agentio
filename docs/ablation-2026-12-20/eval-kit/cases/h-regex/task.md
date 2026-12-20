Build a small regular-expression engine. Export `compile` from `src/index.ts`. Code goes in `src/`, tests in `test/`. No packages, and do
not use JavaScript's `RegExp` for the matching: write the engine yourself.

`compile(pattern: string): Regex` throws a `SyntaxError` for a bad pattern (see below). A `Regex` has:

- `test(text: string): boolean` is true when the **whole** text matches the pattern.
- `search(text: string, from = 0): { start: number; end: number } | null` finds the **leftmost** match that starts at index `from` or
  later; if several matches start there, the **longest** one (so `a|ab` on `ab` gives `{ start: 0, end: 2 }`). `end` is exclusive. An
  empty match is a match. `from` must be a whole number from 0 to `text.length`, else a `RangeError`.
- `findAll(text: string): { start: number; end: number }[]` is the matches from left to right, each found with `search` from where the
  last one ended; after an empty match the next search starts one index later. (`a*` on `baac` gives `[0,0] [1,3] [3,3] [4,4]`.)

Text is read as UTF-16 code units, matching is case sensitive, and there are no flags. The syntax:

- Any character that is not special matches itself. The special characters are `\ ^ $ . | ? * + ( ) [ {`. A lone `]` or `}` is an
  ordinary character.
- `.` matches any character except `\n`.
- `\d` is `0`-`9`; `\w` is `A`-`Z`, `a`-`z`, `0`-`9` and `_`; `\s` is space, `\t`, `\n`, `\r`. `\D`, `\W`, `\S` are their complements.
  `\n`, `\t`, `\r` are the characters. A backslash before any other character means that character itself (`\.`, `\\`, `\-`). A
  backslash at the end of the pattern is a `SyntaxError`.
- `[...]` is a set of characters: single characters, ranges `a-z`, and `\d \w \s \D \W \S` and the escapes above. A `]` right after
  `[` or `[^`, and a `-` first or last, are ordinary characters. `[^...]` is the complement (it matches `\n` too). A range whose
  start is after its end, and a set that is not closed, are a `SyntaxError`.
- `( ... )` groups (no capturing); `|` is alternation. Any alternative may be empty: `a|`, `()`, `(|a)`.
- After an atom (a character, `.`, an escape, a set or a group): `*` (0 or more), `+` (1 or more), `?` (0 or 1), `{n}` (exactly n),
  `{n,}` (n or more), `{n,m}` (n to m). `n` and `m` are whole numbers from 0 to 1000 (written without a sign or spaces), and `m` is at
  least `n`. A `{` that does not begin one of these forms is a `SyntaxError`. Anything that repeats nothing (a repeat at the start
  of the pattern, after `(`, after `|`, or after `^`, `$` or another repeat, as in `a**` and `a+?`) is a `SyntaxError`.
- `^` matches only at index 0 of the text and `$` only at the end of the text, wherever they are written in the pattern (`a^b` matches
  nothing), also when `search` starts later than 0. They take no repeat.
- Unbalanced `(` or `)` is a `SyntaxError`.

**Time.** Matching must take time proportional to (pattern size × text length), whatever the pattern: `(a|a)*b` and `(a*)*c` on a
text of 5,000 `a`s must be quick, so no backtracking that can double its work at each step. A counted repeat like `a{1,1000}`
must also be quick on a text of 5,000 characters.
