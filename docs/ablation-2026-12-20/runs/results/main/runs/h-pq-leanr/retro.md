# Lessons from an earlier task (h-pq)

1. Project: `tsconfig` has `erasableSyntaxOnly`, and tests run through Node's strip-only TypeScript mode. Constructor parameter properties, enums and namespaces fail, and imports need the `.ts` extension.
2. Project: biome 1.9.4 enforces `noParameterAssign` and `useNumberNamespace`. Use `Number.POSITIVE_INFINITY` rather than `Infinity`, and `let i = start` rather than reassigning a parameter. `npx biome check --write src test` fixes the formatting.
3. Project: the Bash tool asks for approval on `python` heredocs, so use the Edit tool for file changes. Running `npm test`, `npm run typecheck` and `npm run lint` needed no approval.
4. Mistake: a Bash heredoc that wrote `.lean/PLAN.md` failed ("Parser did not consume trailing input"), but I launched the critic in the same turn anyway, so it found no plan. Rule: write files with the Write tool, and start the critic only after the file exists.
5. Mistake: I had tests that expected a module that didn't exist yet and counted that failure as "tests fail first". Rule: for the red phase, add a stub export so the tests fail on behaviour, not on a missing import.
6. Mistake: the critic raised a false blocker about return types that the task text already states. Rule: put the full task text and every signature in the critic's prompt, and check each of its "blockers" against the spec before changing the plan.
