# HANDOFF - Agentio eval and ablation (2026-12-20)

For whoever continues this (another account/machine). The owner's usage limit was about to run out. Read this first.

## What the owner wants (goals)
1. Find which kit stages, review types, skills and guards pay, because full Agentio costs 10-50x the tokens/time of plain Claude with no hidden-test advantage. Then make the kit minimal and efficient, keeping the software-factory structure.
2. Questions to answer: is a separate code-review agent needed (and must it be a different agent)? One planner or planner + 3 challengers? Does retro change later runs? Universal flow or scaled by task size? Do ~33 skills help or overload context (is a context-manager agent worth it)? One agent per responsibility, or one builder plus an offline improver that proposes kit edits?
3. Measure non-code benefits separately: showing what was done (flow pages), understanding the user (interview), steering. The flow pages matter to the owner.
4. Guards: with only plan/implement/review far fewer guards are needed; inventory them in the report.
5. Long-term, permanent telemetry in the final kit: one central LOCAL log across all projects (stage + skills used); only an anonymous aggregate summary may go to the public repo, only with owner approval each time. Plus a propose-only periodic improver (weekly) that suggests kit edits for owner approval.
6. FINAL TASK: when all experiments finish, write an orderly, condensed Hebrew report: table + clear recommendation (what was run, what each stage/review type contributed, what to delete, universal vs size-scaled flow, with/without flow, guards, skills, telemetry, retro, flow pages, minimal-kit decision).
Language: owner writes Hebrew, answer in Hebrew. Subscription (not API): measure tokens and minutes, not dollars. Web research is allowed.

## Rules
- Do not commit/push beyond what the owner asked. The Agentio repo is PUBLIC: nothing with personal data, paths or raw project decisions. This branch was sanitized (paths, name, email removed).
- Do not download/execute third-party files. Matt Pocock's skills are vendored in `src/vendor/mattpocock/` (owner's own copies); improve-codebase-architecture can be run from there if the owner asks.

## State at save time
Interim results and tables: `README.md` here. Raw logs: `logs/`. Run outputs (calls, flow pages, retro, catches; workspaces excluded): `runs/`. Harness, cases, simplified kit: `eval-kit/` (runner: abl-run.js, tri.js, runloop.js). Research notes (hypotheses from web summaries, NOT verified facts): `research-notes/`.
Sides: plain, lean (simplified kit), leanr (lean + separate reviewer), leanro/leand (reviewer variants), tier0 (plain + minimal-diff), agentio (full), agentio-nd (no domain skills), skills (plain + Agentio skills), peer (zbite kit).
Original three-way eval (tri-eval): all sides passed all hidden tests on 4 tasks; xl-sheet agentio 30/30 (81 min, 45.8M tokens), peer 29/30 (18 min), plain 30/30 (10 min). Verdict: agentio loses (needs 3 of 4).
Ablation so far: quality about equal across sides; full Agentio 10-50x cost; skills-only arm costs about like plain (so weight comes from flow/hooks, not skills alone); blind judges preferred agentio over plain on h-regex and xl-sql (2 tasks only).

## Still to do
- Missing cells: xl-platform agentio, xl-sql peer, agentio xl-sheet repeats. Runs with 0 tokens are invalid (usage limit); rep2 was such a case.
- More judge rounds (only 2 tasks judged), the retro test (no lesson / prose lesson / hook-enforced lesson), reviewer comparison (none / read-only / executing / same builder second pass), the very-large architecture-scale task, capped interview arm, stratify by files touched.
- Non-code metrics, guard inventory, context-size notes, skills in/out/forced with Skill-call logging.
- Final Hebrew report, then simplify the kit. Build telemetry and the improver later.

## How to resume
The experiment ran in a Claude Code desktop session titled "Ablation: simplified kit, review, retro vs plain" (working folder: the eval ROOT, ablation-eval subfolder). Runs call `claude -p ... --setting-sources project,local --strict-mcp-config`, so user-level skills are not loaded. Windows notes: pnpm needs a shell and `pnpm_config_strict_dep_builds=false`; start detached jobs with PowerShell Start-Process.
