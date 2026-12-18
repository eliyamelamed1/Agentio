# What Agentio can learn from meta-harness research — 18 Dec 2026

**Bottom line:** Agentio is a *harness*: the hooks, skills, roles and flow around a fixed model. The 2026 papers show that a
harness improves most when an agent **reads the raw logs of many past runs, proposes one bounded change, and keeps it only if a
hidden test set improves**. Agentio already has the keep-or-revert gate (0013) and a blind flow-vs-prompt eval (0038). It lacks the
two things the papers rank highest: **raw run logs that survive the session** and **a grader that can tell two harnesses apart**
(today every eval task is passed by both sides, and the judge is one model with 1 to 2 runs).

Top 3: (1) keep raw run logs in a searchable archive (#144), (2) make the eval able to separate harnesses (harder tasks, hidden
holdout, a judge protocol that measures its own noise; this is the evaluation task, #86), (3) every self-change states a predicted
effect and is dropped when the effect does not show (#145). Change 4, fix tools before adding prose, is #146. The first prompt
change (part of 3) ships in its own pull request for the owner to merge.

## 1. The research

| Paper | What it did | Numbers that matter |
|---|---|---|
| [Meta-Harness](https://arxiv.org/abs/2603.28052) (Stanford, 2026) | A coding agent (the proposer) searches over harness code. Every tried harness gets a folder: code, scores, full execution traces. The proposer reads them with grep/cat (median 82 files per round), writes a new harness, it is scored, repeat (~60 harnesses in 20 rounds). [Code](https://github.com/stanford-iris-lab/meta-harness). | Text classification: 48.6%, +7.7 points over ACE with 11.4K vs 50.8K context tokens. TerminalBench-2: 76.4% (Opus 4.6). **Ablation (median / best on the search set): scores only 34.6 / 41.3; scores + summaries 34.9 / 38.7; full raw traces 50.0 / 56.7.** "Access to raw execution traces is the key ingredient." |
| [HarnessFlow](https://arxiv.org/pdf/2611.06254) | Same idea as a search tree: keep all branches, pick a parent by score plus how little it was explored; a library of 21 harness parts. | 69.48% avg on 6 benchmarks vs 65.53 Meta-Harness, 58.59 plain. Exploit-only 73.93, mix 79.33, explore-only 73.65. The best harness often came from an older branch, found at round 10+. Needs an automatic grader. |
| [StarHarness](https://huggingface.co/papers/2608.24804) | One bounded patch per round; tasks split into a search set the proposer sees, a **hidden selection set** that decides keep/revert, and a holdout for the final number. Forbids task-specific branches and grader text in prompts. | ITBench SRE 40.0 → 75.0%; 21 patches kept across 3 benchmarks. Best patches: fix tool interfaces, make hidden conventions explicit, move repeatable work into deterministic tools. |
| [Agentic Harness Engineering](https://arxiv.org/html/2604.25850v2) | Each harness part is a file in git; a debugger agent turns raw trajectories into layered reports; **every edit ships with the fixes and regressions it predicts**, checked next round; failed edits rolled back. | TerminalBench-2 69.7 → 77.0%. By part: memory +5.6, tools +3.3, middleware +2.2, **system prompt alone −2.3** points. Predicted fixes right 33.7% (random 6.5%); predicted regressions only 11.8%. |
| [Harbor](https://arxiv.org/html/2604.20938) | Treats harness features as flags and tunes them as noisy optimization. | Stacking published tricks by hand **made it worse** (15/89 baseline → 12/89 with three added). Two silent integration bugs went unseen in manual review. |
| [SoL-Pi](https://arxiv.org/pdf/2609.20519) | An agent reads traces and proposes efficiency changes; a change must keep every quality metric inside a tolerance fixed in advance and improve at least one cost metric. | 49% fewer tokens at 93.7% of the score; ObservationPack alone +5.3% score and −6.1% tokens. Held-out tasks never feed back into the search. |
| [Priority ranking](https://arxiv.org/html/2605.22505) | Measures the optimizers themselves. | 44–51% of optimizer steps are harmful; 94.4% of non-prompt errors survive to the final harness; optimizers predict whether their own change helps at 0.39–0.57 (coin flip 0.50). |

**LLM as a judge** (asked by the owner):
[The Coin Flip Judge?](https://arxiv.org/pdf/2606.13685): the same judge on the same pair flips 13.6% of runs on average (up to
56%); two judges agree 76% (κ 0.51); one judge picked the first-shown answer 72% of the time. Recommends ≥10 runs, swapped order,
two judges from different providers (its high-stakes protocol), and reporting the flip rate.
(A second study, arXiv 2606.19544, reported the same pattern at larger scale, but its arXiv status was disputed when this was
checked, so nothing here rests on it.) None of the harness papers above lets an LLM judge decide keep or revert: they use automatic graders.

## 2. What Agentio is, in these terms

| Idea | Agentio today | Gap |
|---|---|---|
| Harness | hooks, skills, roles, flow (`src/`), installed into `.claude/` | — |
| Archive of tried versions with scores | `docs/flow-stats/` (10 flows: 2375 min of work, 132 stops), `docs/flow-runs/` (2 runs) | **No raw traces.** `log.jsonl` stores a path to the session transcript on the machine that ran it; checked today, the path no longer exists. The papers' most important input is gone after each session. |
| Proposer | retro (3 lessons per flow → `LESSONS.md`), weekly check (0034, 0035) | Reads one flow from memory, not many runs' raw logs. |
| Keep only if better | `src/evals/gate.js` (0013) | Level 1 only: no model runs, so it sees mechanics, not whether agents behave better. |
| Grader | hidden tests + blind judge (`src/evals/compare-spec.json`, 0038) | Ceiling: both sides passed 46/46 hidden tests, so tests could not separate them. Judge: one model, 1 run per side, a second only when close. Gaps of 1–2 points out of 10 are inside the noise above. |
| Hidden selection set / holdout | — | The same 5 compare cases would both tune and judge any change. |
| Edit as prediction | — | Lessons state a rule and what happened, never what should change. |
| Part-by-part value | `docs/hooks-effectiveness-2026-12-14.md`, hook counts per flow, `src/evals/ablation.md` (designed, not run) | Good start. Summed over the 10 flow-stats: flow-guard helped 25, friction 136, dead end 8; flow-proof 7 / 1 / 0; agent-model 5 / 3 / 0. |

What Agentio already does that the papers recommend: one change at a time, revert on worse (gate), fresh reviewers that did not
write the work, decisions and lessons kept in files in git, cost tracked per flow, and a blind comparison against a plain prompt.

## 3. Ranked changes

Ranked by expected gain for the cost. Each names the test that would show it; running the tests is the evaluation task's job (#86).

| # | Change | Part of Agentio | Why (evidence) | Cost | Test that proves it |
|---|---|---|---|---|---|
| 1 (#144) | **Keep raw run logs**: copy each flow's transcripts (main + helpers), firings and stats into a searchable archive outside the session (a private repo or storage), one folder per run, linked from flow-stats | flow-log hook, `docs/flow-runs/` | Raw traces 50.0 vs summaries 34.9 (Meta-Harness). Without them no proposer, human or agent, can find why a run went wrong | M: copy + privacy scrub; Agentio is public, so logs go to a private place | After 5 flows: every flow-runs entry opens a transcript that exists |
| 2 (#86) | **An eval that can separate harnesses**: harder tasks (no ceiling), a hidden selection set and a holdout, hidden tests as the main grade, judge only second with swapped order, 2 providers, ≥10 runs and its flip rate reported | `src/evals/` (#86) | StarHarness and SoL-Pi gains rest on hidden splits; judge flip 13.6% | M–L: tasks + token cost | Two versions known to differ (e.g. with and without the plan critic) are told apart on the holdout; the judge's flip rate is reported |
| 3 (#145) | **Every self-change is a prediction**: a lesson or rule states what it should change and how to see it; after N flows a lesson whose effect never showed is removed | retro.md, gate, weekly check | AHE: predicted fixes 5× better than random, and the check removes bad edits; 44–51% of optimizer steps are harmful | S for the prompt (this task's first change); M to automate removal | Over 10 flows: share of lessons with a checked prediction; lessons removed |
| 4 (#146) | **Fix tools before adding prose**: turn the top friction into tool or hook fixes instead of more skill text | hooks, `src/guards/` | AHE: system prompt alone −2.3, tools +3.3; StarHarness's best patches were tool fixes; flow-guard friction 136 vs helped 25 | M | Friction per flow falls with no drop in "helped" |
| 5 | **Shrink the starting context by ablation**: run the designed one-guide-at-a-time cut | `src/evals/ablation.md` | Harbor: stacked tricks hurt; SoL-Pi: half the tokens at ~94% of the score | M (runs) | The ablation rule in ablation.md |
| 6 | **Agentio proposes its own changes from the archive** (the loop below), owner approves each | new skill | All papers: gains come from the loop, not from one edit | L, only after 1 and 2 | Kept changes improve the holdout |

## 4. The loop, in one page

```
archive (raw logs + scores of every run)            ← change 1
   │
   ▼
proposer agent (fresh, reads logs with grep/cat; a short skill says where to read and what it may change)
   │  one bounded change + its prediction ("fixes X, may break Y")   ← change 3
   ▼
search set runs  →  hidden selection set decides keep / revert   ← change 2
   │                       (never shown to the proposer)
   ▼
owner approves each kept change (pull request)  →  holdout number reported, never used to choose
```

Settings the owner chose: the proposer may change **prompts and settings only**; the owner approves every change; proof is
before/after runs on both invented and past tasks. Start from today's Agentio (Meta-Harness's proposer did best building on strong
existing harnesses); revisit older variants, not only the last one (HarnessFlow); one change per round so a regression can be traced (Meta-Harness).

**What Agentio must never change about itself** (outside the loop's reach): the safety list (secrets and env files, pushing to
main, force push, deleting the root, bypassed hooks or skipped tests), the owner's two approvals, review independence (a
writer never reviews its own work), the graders and the hidden sets themselves, the eval rules and budgets, and the facts scan.
A loop that can edit its own grader can only report that it improved.

## 5. Before and after for the first change

The first change (lessons state `Predicts: … · Check: …`) is a prompt change, so its proof is behaviour, measured by #86:
the same retro step run on 3 past flows (their `.flow/` records) and 2 invented ones, before and after, 3 runs each. It worked if
lessons after the change carry a checkable prediction in at least 4 of 5 cases, and the Level 1 gate shows no case worse.

## Limits

The papers tune on public benchmarks, with large budgets (one run took about 32 hours); gains may not carry to Agentio's tasks. Several
results come from one benchmark or one campaign. Numbers here were read from the papers' own pages on 18 Dec 2026.
