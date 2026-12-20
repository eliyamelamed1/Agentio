- Ranges are kept sorted in a structure searched by binary search (or a balanced tree); no loop over the integers of a range.
- add and remove merge and split in one pass over only the ranges they touch; `size()`, `at` and `rank` do not walk every range on
  every call (a running total, or a tree with sums).
- Boundaries are handled on purpose: touching ranges merge, remove splits a range in two, empty ranges do nothing, bad arguments throw
  before any change, the 1e15 limit.
- Every rule of the task is tested, including the counts that add and remove return and gaps at the edges.
- Small, named functions; the input check is in one place.
