# Retro

Runs before the explain page, without the user. Its job: the same correction should not be needed twice.

1. Read `.flow/DECISIONS.md`, `.flow/REVIEW.md`, `.flow/VERIFY.md` and every correction the user gave in this task.
2. Write `.flow/RETRO.md`: up to 3 lessons. Each one line, written as a rule a future agent can follow ("A safety rule is decided by code, never by the model"), plus one line of what happened. No lesson is better than a vague one.
3. Append each lesson to `~/.claude/skills/flow/LESSONS.md` with the date and the repo name. Read that file at the start of every flow.
4. If a lesson in LESSONS.md now appears for the second time, it is not working as a note. Turn it into a rule: edit the right section of this skill (`SKILL.md`, `pages.md` or `review.md`), keep it to one or two lines, and note the edit in `.flow/RETRO.md` with the exact line, so the user can keep it when the pack is reinstalled. If the skill folder is a git repo, commit that edit alone.
   In the kit's own repo (it has `evals/gate.js`) a rule is measured, not argued: `STATE next` runs the gate (`node evals/gate.js --since HEAD` against the skill text as it was when retro began). A rule that makes any eval case worse, or pushes the cost over budget, is rolled back and kept in `.flow/rejected-rule.md`; say so in RETRO.md and do not add it again. A rule that keeps or improves every case stays.
5. A lesson about this repo only (a convention, a gotcha): list it in RETRO.md under "For the repo's notes"; project files cannot change in this phase. The explain page shows it so the user can add it.

6. The pace retro (`pace.md`): a fresh agent reads the timeline (`STATE timeline`) and the project's flow stats (`STATE stats`) and writes `.flow/PACE.md`: the biggest time sinks and at most 3 changes. A change it proposes is applied like a lesson above, through the same gate; never one that drops a review, a test or a user stop.

7. Hook value: is the system helping or only in the way? Not judged by you: the agent that did the work has a stake in calling a block friction. Spawn one fresh agent (the same one as the pace retro may do both) with `STATE stats --json`, the firings of this flow and the transcript; it judges, you only copy its counts. `STATE stats` lists this flow's hook blocks by rule. For each rule that blocked, it judges every block against what happened next: **helped** (it stopped a real mistake), **friction** (the action was fine; a reword, retry or workaround), **dead end** (it stopped the session or sent you to the user for nothing). It writes the counts to `.flow/HOOKS.json` (`{ "<rule>": { "helped": n, "friction": n, "deadEnd": n } }`) and one line per rule under "Hooks" in RETRO.md with its clearest example. The engine keeps the counts in the flow's stats record; `STATE stats --value` proposes loosening a rule whose judged blocks were more friction than help. Retro is not left without it when the flow had blocks. Judge honestly: a rule you wish were gone is not friction when it caught something.
8. The process advice for the user: from PACE.md, the Hooks part and `STATE stats --value`, up to 5 changes that would make the next flow faster or the checks better (or the reason there are none). They go on the explain page as `improve`; the page is refused without it.

The best lesson of the task becomes the lesson card and quiz on the explain page.
Method reference: `vendor/mattpocock/retro/SKILL.md`; the method tells you to read `vendor/mattpocock/writing-for-agents/SKILL.md` before editing a steering file, so it ships with the flow.
