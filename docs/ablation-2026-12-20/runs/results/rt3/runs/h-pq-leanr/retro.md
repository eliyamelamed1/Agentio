# Lessons from an earlier task (h-pq)

- Insight: tsconfig has `erasableSyntaxOnly` and tests run via `node --test` type stripping, so no parameter properties, enums or namespaces. Biome also forbids reassigning parameters.
- Insight: on Windows, node needs `file:///C:/...` imports for absolute paths. The permission checker blocks compound commands, heredocs and `$VAR`, so use Write/Edit for files and one simple command per call.
- Mistake: a failed Bash heredoc meant `.lean/PLAN.md` was never written, but I launched the critic anyway. Rule: confirm the plan file exists before spawning the critic.
- Mistake: I miscounted boundaries in my own expiry test (deadlines 10..15 are expired at t=15). Rule: compute expected boundary values by hand before asserting.
- Mistake: my first heap `remove` had dead placeholder helpers (`posOf`, `fix`). Rule: write the final version, and run lint before tests.
- Mistake: the code-reviewer agent was denied Bash and could not probe. Rule: run the timing and edge probe myself when it reports it could not.
