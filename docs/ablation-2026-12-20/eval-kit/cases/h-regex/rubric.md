- The pattern is parsed once into a tree, then compiled to a small program (or NFA); matching simulates all threads at once, with each
  state held once per position. No recursive backtracking over the text.
- Leftmost-longest is decided by the thread order and the start index carried by each thread, not by trying every start and every end.
- Parsing is separate from matching; each syntax error of the task has its own check and message; the input check is in one place.
- Counted repeats are expanded or counted without building anything that grows with the text.
- Every rule of the task is tested: leftmost-longest against alternation, empty matches in findAll, anchors with `from`, each escape and set form,
  each SyntaxError, and the two time cases.
