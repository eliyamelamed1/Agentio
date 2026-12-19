---
name: evals
description: Use when a kit change must be measured: coverage on each change, blind runs before a release.
applies: any task
---

# evals: did a change to the kit help?

Run from the kit's own folder (the Agentio clone or home): the scripts are in `evals/`, not in `.claude/`. The kit cannot call
a model; you run the model steps with fresh agents. Details and limits: `evals/README.md`; the case format: `evals/CASES.md`.

## Which level

| When | Run | Cost |
|---|---|---|
| Every change to the kit | `node src/evals/check.js --compare` (also run by `node run-tests.js`) | seconds, no model |
| A retro edits skill text | nothing: the engine runs `node src/evals/gate.js` before the flow leaves retro | seconds, no model |
| Before a release, or to choose between two designs | Level 2 below | many tokens: 3 runs per side per case |
| Is Agentio worth its cost against peer and plain Claude? | `node src/evals/tri-run.js` (`evals/tri.md`), with no flow open | 12 headless Sonnet runs, up to an hour each |

`--compare` says better, same or worse per case against `evals/baseline.json`; a worse case fails. After a change is merged,
outside any flow: `node src/evals/check.js --update-baseline`, and the diff goes in the pull request.

## Level 2, step by step (you are the orchestrating agent)

1. `node src/evals/run.js plan --a <old ref> --b <new ref or .> --cases all --runs 3 --out <dir>`. It installs each side in its
   own sandbox and writes one task packet per run in `<dir>/packets/`.
2. Spawn one fresh agent per packet, in parallel (at most 5 at a time), and give it ONLY the text of its packet: no task
   summary of yours, no other packet, never `key.json`. Wait for all of them.
3. `node src/evals/run.js score-plan --out <dir>`: one scoring packet per case and pair, the two results under blind labels. It points
   the scorer only at neutral work copies (`<dir>/scoring/work/`), never at a sandbox; if it refuses, rename or remove what it names.
4. Spawn ONE fresh scorer agent per scoring packet, again given only the packet. It writes the JSON answer the packet names.
5. `node src/evals/run.js report --out <dir>`: two scores and a verdict per case, and the cost per side.

Fewer than 3 valid runs on a side is "not enough runs"; "better" or "worse" only when every valid run of one side scores strictly
higher than every valid run of the other, else "same (within noise)". 3 runs per side can only show a large, consistent difference; complete separation of 3 vs 3 happens by chance about 1 time in 10 when there is no real difference — treat a single 'better' as a hint, and repeat before acting on a close call. Report the verdicts as they are, per case, and re-run
the answers the report lists under "Invalid scorer answers (re-run these)". Spot-check one scorer answer per case against its packet: a scorer can be
wrong. With a signed-in CLI, `--runner claude-cli` runs steps 2 and 4 itself; it probes first and says so if it cannot.
