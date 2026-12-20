- Lexing and parsing, evaluation, the dependency graph and recalculation, and CSV live in separate modules with small interfaces;
  `src/index.ts` only re-exports.
- A formula is parsed once, when it is set, not every time it is evaluated.
- Recalculation visits only the changed cell and its dependents, in an order where every cell comes after what it depends on; it
  is iterative (no recursion over the length of a chain) and finds cycles as part of that order, not by a second pass.
- Ranges are not expanded cell by cell into the dependency graph; a big range over an almost empty sheet stays cheap.
- Every rule of the task is tested: precedence and the left chain of `^`, each coercion, lazy `IF` and `IFERROR`, error spreading
  order, cycles that form and are cut, `set`'s list of changed cells, CSV quoting, and the long chain.
- The follow-up (`$`, copy, insertRow) is added as new modules and small hooks, without rewriting the evaluator; copy and insertRow
  share one way of moving references.
- Names follow the task's words (precedents, dependents, set, loadCSV, copy, insertRow).
