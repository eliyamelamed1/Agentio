- Patterns are stored in a trie (a tree by segment), static children in a map, one parameter child, one wildcard child; no loop over
  all patterns, no regular expression per pattern.
- Matching backtracks in the order static, parameter, wildcard, and does it without losing the params of the path taken.
- The shape clash is decided by the tree itself (the same node reached), not by comparing strings.
- Boundaries on purpose: root, trailing slash, empty segments, query and hash, bad percent-escapes, wildcard needing one or more segments.
- Every rule of the task is tested, including the backtracking example and each way `add` throws.
- Small, named functions; no state is changed when `add` throws.
