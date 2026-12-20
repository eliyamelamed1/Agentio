# Lessons from an earlier task (h-pq)

- Project: tests run with `node --test` straight on `.ts` files, so imports need the `.ts` extension. `tsconfig` has `erasableSyntaxOnly`, so constructor parameter properties are not allowed. `npm run lint` is biome 1.9.4 and rejects the global `Infinity` (use `Number.POSITIVE_INFINITY`); `npx biome check --write src test` fixes it.
- Project: the Bash tool refused heredocs containing braces and `>>` redirects into `.lean/` ("expansion obfuscation" and approval prompts). Writing files with the Write tool worked every time.
- Mistake: my first two Bash heredoc calls failed, so the first plan was never written. I launched `plan-critic` anyway, and it judged an incomplete plan. Rule: confirm the plan file exists before launching the critic.
- Mistake: I wrote the code in the same pass as the tests, so I never saw them fail. Rule: run the tests against an empty stub first, as the lean steps require.
- Mistake: `code-reviewer` lost Bash access and never ran its probes, typecheck or lint. Rule: after a reviewer reports it could not run something, run those checks myself before finishing.
