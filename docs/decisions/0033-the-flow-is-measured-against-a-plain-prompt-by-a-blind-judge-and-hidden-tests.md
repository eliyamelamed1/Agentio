# 0033 The flow is measured against a plain prompt by a blind judge and hidden tests

- **Decision:** Whether the flow beats a plain prompt is measured, not argued: five tasks (three real past ones replayed from the commit before they landed, two invented) run once each way on the smallest model that does them, headless, each in a fresh copy; a fresh agent scores both diffs blind (labels X and Y in random order) and hidden tests run on both. The flow wins if it scores higher on at least 3 of 5 and passes at least as many hidden tests; the token ratio is stated either way (`evals/compare.js`). A close result gets one more round.
- **Why:** Every rule and step of the flow was argued, never compared with doing without it; the owner asked for a number judged by an agent that did not do the work.
- **Rejected:** Three runs per side as in the ablation: 30 runs, too many tokens for a first answer; a second round only when close.; The owner judging: the owner sees only the result.; Judging the flow's own pages too: they would tell the judge which side it is.
- **Date:** 2026-12-15
