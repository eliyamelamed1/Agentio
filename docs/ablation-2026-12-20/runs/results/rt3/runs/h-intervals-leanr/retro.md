# Lessons from an earlier task (h-intervals)

- Project: tests run with `node --test` directly on `.ts` files, so imports need the `.ts` extension. Biome lint rejects `noParameterAssign` and `useConst`, so parameters can't be reassigned. Running `npx biome check --write` fixes only some of these.
- Project: the Bash tool rejects a Python heredoc with a "multiple operations" prompt, and a `.lean` heredoc failed to parse. Use Write and Edit for file content instead.
- Mistake: I spawned the plan critic before the plan file existed, because the heredoc had failed silently. Rule: check that `.lean/PLAN.md` exists before spawning the critic.
- Mistake: `popLast` returned a node that still had its left subtree attached. Re-merging it duplicated nodes and caused a stack overflow, which the scale test caught. Rule: detach a node's children when popping it from a tree.
- Mistake: a typo, `ccur`, got past typecheck and showed up only at runtime. Rule: run the tests right after writing the code, before lint cleanup.
