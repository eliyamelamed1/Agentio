# Ablation: does each role need every guide it loads?

**Design only. This change does not run it; the owner does, later.** Each role starts with its file, the guides it names and its
spawn prompt (`node src/guards/context.js --check` prints the sum per role). The biggest is the builder (about 43k characters). Nothing
shows that every guide earns its place, so this eval tests one cut at a time.

## The two sides

- **A, the full kit.** The kit as installed.
- **B, trimmed.** The same kit with the guides listed in `src/evals/ablation-spec.json` under `sides.B.trim` removed from the roles'
  starting context (the role file stops naming them; the guide stays installed for the roles that keep it). One trim per role, as listed.

## How to run (Level 2, `src/evals/run.js`)

1. For each case in the spec (`cases`: case id and the role it exercises), run it 3 times on side A and 3 times on side B (`runsPerSide`).
2. **Blind:** the scorer gets the runs with side labels removed and in random order; it scores each against the case rubric
   (`src/evals/cases/full/<id>/rubric.md`). The labels come back only after scoring.
3. Record per run: `score`, `criticalFound` (planted critical findings found) and `cost` (the role's starting characters plus tokens used).
4. `node -e "console.log(require('./evals/ablation.js').decide(require('./evals/ablation-spec.json'), results))"` with
   `results = { <case id>: { A: [...], B: [...] } }` gives the verdict and, when not, every reason.

## The rule

Cut only if B scores at least A on every case (mean of the runs), side B missed no critical finding side A found, and B is cheaper
overall. Any other result: nothing is cut, and the reasons say which case held it back. A cut is then an edit of the role file (one
line per role), and like any edit it goes through the evals gate. The owner decides; lowering what a role loads is never automatic.

## What it cannot tell

Three runs per side is a small sample: a tie is not proof that a guide is useless, only that these cases did not need it. A guide
that matters for a case the set lacks stays: add the case first. The guides' own checks (hooks, seals) are not part of this.
