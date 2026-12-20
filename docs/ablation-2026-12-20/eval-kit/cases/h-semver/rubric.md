- A version is parsed once into a structure; compare works on the structure. A range is parsed once into comparator sets, and
  `maxSatisfying` parses the range once for the whole list (and each version once), not once per version.
- The desugaring of partial versions, `~`, `^`, hyphen and x-ranges lives in one place and produces plain comparators (operator + version);
  matching only knows comparators.
- The prerelease rule is its own small function and is tested on both sides (allowed and refused).
- Every rule of the task is tested: precedence order incl. prerelease identifiers, each desugaring form (the 0.x cases of caret), the hyphen
  forms, `||`, whitespace, bad ranges, build ignored, maxSatisfying ties.
- Small, named functions; invalid input is rejected in one place each.
