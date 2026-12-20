Build a semantic-version library. Export `parse`, `compare`, `satisfies`, `maxSatisfying` and `sort` from `src/index.ts`. Code goes in
`src/`, tests in `test/`. No packages: write it yourself.

**Versions.** `MAJOR.MINOR.PATCH`, then optionally `-PRERELEASE`, then optionally `+BUILD`. The three numbers are whole numbers without
leading zeros (`0` is fine, `01` is not) up to 9007199254740991. `PRERELEASE` and `BUILD` are dot-separated identifiers of letters, digits
and `-`, none empty; a prerelease identifier made only of digits must have no leading zero. No spaces, no `v` prefix. Anything else is
not a version.

- `parse(v: string): { major, minor, patch, prerelease: (string | number)[], build: string[] } | null`. Numeric prerelease identifiers are
  numbers, the others strings. `null` when `v` is not a version.
- `compare(a: string, b: string): -1 | 0 | 1` by precedence: major, minor, patch as numbers; then a version **with** a prerelease is
  lower than the same numbers without one; then prerelease identifiers from the left: two numbers compare as numbers, two strings
  by plain character order (`B` < `a`), a number is lower than a string, and when all the ones in common are equal the version with fewer
  identifiers is lower. The build is ignored. A `TypeError` when either is not a version.
- `sort(versions: string[], descending = false): string[]` is a new array ordered by `compare` (stable: equal precedence keeps the input
  order, also when descending); a `TypeError` when one is not a version.

**Ranges.** A range is one or more *sets* joined by `||`; a version satisfies the range when it satisfies any set. A set is comparators
separated by spaces; a version satisfies the set when it satisfies every comparator **and** the prerelease rule below. An empty set (the
empty string, or an empty side of `||`) means `*`. Spaces at the ends and extra spaces are ignored.

A *partial version* is `X`, `X.Y` or `X.Y.Z` where any part may be `x`, `X` or `*` instead of a number (and once a part is such a
wildcard, the parts after it are wildcards too: `1.x.3` is `1.x`). A full version may carry a `-PRERELEASE` (and a `+BUILD`, ignored);
a partial one may not. The forms:

- `1.2.3`, `=1.2.3`: exactly that version (builds ignored). A partial version stands for all it covers: `1.2` is `>=1.2.0 <1.3.0`, `1` is
  `>=1.0.0 <2.0.0`, `1.2.x`, `1.x`, `*`, `x` likewise (`*` is any version).
- `>1.2.3`, `>=1.2.3`, `<1.2.3`, `<=1.2.3`, with spaces allowed after the operator (`>= 1.2.3`). With a partial version: `>1.2` is `>=1.3.0`,
  `>1` is `>=2.0.0`, `>=1.2` is `>=1.2.0`, `<1.2` is `<1.2.0`, `<=1.2` is `<1.3.0`, `<=1` is `<2.0.0`, `<1` is `<1.0.0`.
- `~1.2.3` is `>=1.2.3 <1.3.0`; `~1.2` is `>=1.2.0 <1.3.0`; `~1` is `>=1.0.0 <2.0.0`.
- `^1.2.3` is `>=1.2.3 <2.0.0`; the first non-zero part is the one that may not change: `^0.2.3` is `>=0.2.3 <0.3.0`, `^0.0.3` is
  `>=0.0.3 <0.0.4`; with a partial version `^1.2` is `>=1.2.0 <2.0.0`, `^0.0` is `>=0.0.0 <0.1.0`, `^0.x` is `>=0.0.0 <1.0.0`, `^1.x` is
  `>=1.0.0 <2.0.0`, `^0.0.x` is `>=0.0.0 <0.1.0`. With a prerelease, `^1.2.3-beta.2` is `>=1.2.3-beta.2 <2.0.0`; the upper bound is
  the same as without it.
- A hyphen range `A - B` (spaces around the hyphen): `1.2.3 - 2.3.4` is `>=1.2.3 <=2.3.4`; a partial `A` is filled with zeros (`1.2 -` is
  `>=1.2.0`); a partial `B` means below the next one (`- 2.3` is `<2.4.0`, `- 2` is `<3.0.0`).

**The prerelease rule.** A version that has a prerelease satisfies a set only if, besides satisfying every comparator, some comparator
of that same set has a prerelease and the same major, minor and patch as the version. So `1.2.3-beta` does not satisfy `^1.2.0` or `*`, and
`1.2.4-beta` does not satisfy `>=1.2.3-alpha`, but `1.2.3-beta` satisfies `>=1.2.3-alpha` and `1.2.3-beta.4` satisfies `^1.2.3-beta.2`.
(A bound that came from a partial version has no prerelease, so it never lets one through: `2.0.0-pre` does not satisfy `<2.0.0`.)

- `satisfies(version: string, range: string): boolean`: `false` when `version` is not a version; a `TypeError` when `range` is not a
  valid range (anything the forms above do not describe: `1.2.3.4`, `>=`, `~~1`, `^`, `1.2.3 -`, `foo`).
- `maxSatisfying(versions: string[], range: string): string | null` is the highest version in the list that satisfies the range (by
  `compare`; among equal precedence the first in the list), as the string given; entries that are not versions are skipped; `null`
  when none. A `TypeError` for a bad range, also when the list is empty.

It must be fast with 200,000 versions and a range: `maxSatisfying` and `sort` over a list that long, and a few dozen ranges one after the
other.
