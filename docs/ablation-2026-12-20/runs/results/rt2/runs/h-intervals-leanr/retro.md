# Lessons from an earlier task (h-intervals)

1. Project: `npm test` runs `node --test` on `.ts` files directly (type stripping, so imports need the `.ts` extension). Biome's lint bans the comma operator and parameter reassignment, so run `npx biome check --write src test` before declaring done.
2. Project: The Bash tool here refuses compound commands (`;`, `for`, `cd &&`, heredocs with python), so run one simple command per call and use Write/Edit for files.
3. Mistake: I spawned the plan critic in the same turn as the failed plan write, so it reviewed nothing. Rule: confirm the plan file exists before spawning the critic.
4. Mistake: I answered the first "fast with 100k ranges" requirement without calling `ranges()` and `toString()` after every change, and I called an O(n) cost "inherent" before measuring. Rule: put every method in the scale test from the start and profile per method.
5. Mistake: I made up test expectations by hand (`at(2)` was wrong, and `1.5` is inside `[1,5)` numerically). Rule: derive expected values from the spec before running, and don't "fix" code to fit a mistaken expectation.
6. Mistake: I estimated that sharing frozen pairs would be acceptable and only found out afterward that fresh pairs cost about 10× more per `ranges()` call. Rule: when a design choice trades correctness against speed, ask the user first or measure both before choosing.
