# Lessons from an earlier task (h-intervals)

- Project: tests run with `node --test` straight on `.ts` files (erasable syntax only, `.ts` import extensions), and the lint/format tool is biome 1.9.4. A script run by absolute path needs a `file:///C:/...` import URL on Windows.
- Project: Bash heredocs and compound commands (`cd … && python - <<EOF`) get blocked by the permission checker, and that blocked the reviewer's probes too. Write files with Write or Edit and run one plain command.
- Mistake: I wrote `.lean/PLAN.md` with a heredoc that failed to parse, and the critic reviewed a missing file. Rule: confirm the plan file exists before spawning the critic.
- Mistake: I accepted "ranges() must be O(n) anyway" and finished without the user's real requirement of a fast call after every change. Rule: when the spec says a call must not go through all the ranges, design the output path (cache, shared frozen data, bulk copy) first, and put that call in the scale-test loop.
- Mistake: a flat mirror array made inserts slow (the scale test went from 1.4 s to 7 s), and I only noticed because I re-ran the existing scale test. Rule: after adding a mirror structure, re-time every existing scale test.
- Mistake: my first chunk test never reached the 1,024-per-chunk split limit, and my own test mutated a frozen pair. Rule: size tests above each internal threshold, and re-check old tests when a contract changes.
