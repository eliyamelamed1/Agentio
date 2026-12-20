Build a set of integers that is stored as ranges. Export `createIntervalSet` from `src/index.ts`. Code goes in `src/`, tests in `test/`.
No packages: write it yourself.

A range is written `(start, end)` and means the integers `start`, `start+1`, ... `end-1` (the end is **not** in it). Every `start` and
`end` argument must be an integer with an absolute value of at most 1e15, else the call throws a `RangeError` and changes nothing.
`start > end` also throws a `RangeError`. `start === end` is an empty range: allowed, and it does nothing.

`createIntervalSet(): IntervalSet` has:

- `add(start, end): number` puts every integer of the range in the set; returns how many integers were **not** in the set before.
- `remove(start, end): number` takes every integer of the range out; returns how many integers were in the set before.
- `has(n): boolean` is true when the integer `n` is in the set (a `n` that is not an integer is not in the set).
- `size(): number` is how many integers the set holds.
- `ranges(): [number, number][]` is the set as the fewest ranges, sorted from low to high. Ranges that touch are one range:
  after `add(1,3)` and `add(3,5)` it is `[[1,5]]`. A new array on each call.
- `gaps(start, end): [number, number][]` is the part of the range `(start, end)` that is **not** in the set, as sorted ranges (the
  same form as `ranges()`; the first and last are cut to `start` and `end`). `[]` when the range is empty or full.
- `at(k): number | undefined` is the k-th smallest integer in the set, counting from 0; `undefined` when `k` is not an integer from 0 to
  `size() - 1`.
- `rank(n): number` is how many integers in the set are smaller than the integer `n` (a `n` that is not an integer throws a `RangeError`).
- `toString(): string` writes `ranges()` as `[1,5) [7,9)` (a space between ranges); the empty set is the empty string.

It is used with ranges that are very wide (`add(-1e15, 1e15)`), so it must never visit the integers one by one. It must stay fast
with 100,000 ranges in the set and a call to each method after every change: a call that goes through all the ranges on every call is
too slow.
