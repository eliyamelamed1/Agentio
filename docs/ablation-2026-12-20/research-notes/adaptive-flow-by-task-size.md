# Research notes: scaling the workflow to task size

Collected 2026-12-20 by a research subagent. Only the Uvik page was fetched in full; the others rest on search-result summaries. Raw material for the final report; nothing here is a test result of ours.

| Source | Year | URL | Finding | Strength |
|---|---|---|---|---|
| Uvik SDD benchmark | 2026 | https://uvik.net/spec-driven-development-benchmark/ | 50 brownfield Python tickets, Sonnet, spec frameworks vs no-spec control. Merge rate 72% control vs 80-84% spec. 6+ files: 50% vs 80%. 3-5 files: 70% vs 80-85%. 1-2 files: control 85% vs 80-85%. Bug fixes: control 90%, same as best spec. Refactors 80% in all arms. Spec phase 12-28 min, 28-44% of tokens | Moderate-weak: 10 tickets per cell, page states +-10 pt noise, cost figures do not reconcile |
| Towards a Science of Scaling Agent Systems (Google) | 2025 | https://arxiv.org/abs/2512.08296 | Multi-agent +81% on parallelizable work, degrades sequential planning 39-70%; independent agents amplify errors 17.2x vs 4.4x centralized | Moderate, not coding-specific |
| Anthropic multi-agent research system | 2025 | https://www.anthropic.com/engineering/multi-agent-research-system | Effort-scaling rules in prompts; agents ~4x chat tokens, multi-agent ~15x; pays only when task value is high | Moderate, research not coding |
| Building effective agents | 2024 | https://www.anthropic.com/engineering/building-effective-agents | Simplest solution first; add complexity only when needed | Guidance |
| SWE-Bench Pro | 2025 | https://arxiv.org/abs/2509.16941 | Patches ~107 lines across 4.1 files vs 11.6 lines in Verified; top models ~23% on Pro vs 70%+ on Verified | Moderate |
| Don't Over-Engineer It | 2026 | https://arxiv.org/pdf/2612.04613 | Patches 0.67x to 8.2x reference size; "minimal changes" prompt cut overengineering ~40% with no significant resolve-rate change | Moderate, summary only |
| Overeager Coding Agents | 2026 | https://arxiv.org/pdf/2605.18583 | Removing an explicit scope statement raised out-of-scope actions from 0% to 17.1% on Claude Code | Moderate, summary only |
| Triage / Scrouting | 2026 | https://arxiv.org/html/2604.07494 , https://arxiv.org/pdf/2608.04804 | Route task to a model tier before generation; Scrouting matched best single model on SWE-bench Pro at ~1/5 cost | Weak-moderate |
| Consequence-aware routing | 2026 | https://arxiv.org/html/2606.04402 | Difficulty-aware routing can underperform random; predicting cost of a wrong answer cut loss 22-33% | Weak-moderate |
| How Do AI Agents Spend Your Money? | 2026 | https://arxiv.org/pdf/2604.22750 | Human-labeled difficulty only weakly predicts token use | Weak |
| METR developer RCT | 2025 | https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/ | 19% slower with AI while believing 20% faster | Strong design, small, early-2025 |
| Claude Code plan-mode guides | 2025-26 | https://code.claude.com/docs/en/permission-modes.md | Practitioner guidance: skip planning for one-sentence or one-file edits; plan at roughly 3+ files, refactors, schema work | Weak, mostly third-party blogs |

## Conclusions (with confidence)
1. Scale the process to the task. Moderate-high.
2. Files touched is the best cheap signal (cutoff around 3+ files), plus task type (feature/pipeline benefits; bug fix with failing test and green-test refactors do not), whether the work splits into independent parts, and ambiguity (inference). Moderate.
3. Heavy flow on easy tasks mostly costs tokens and minutes rather than hurting quality; agents overbuild and go out of scope by default, and a short "minimal diff, stay in scope" instruction fixed much of that. Moderate.
4. Multi-agent is not a default upgrade: helps parallel separable work, hurts sequential, ~15x tokens. For sequential coding prefer plan then implement then review in one thread. Moderate.
5. "Difficulty" is hard to predict; use cheap structural signals, a scout step is promising but unreplicated. Low-moderate.
6. Planning and review start to pay at roughly 3+ files or a feature-sized ticket; treat 3 files as a threshold to test, not a law. Low-moderate.

## Suggested experiments
1. Tiered A/B on real tickets: Tier 0 plain with "minimal diff, stay in scope"; Tier 1 plan then implement; Tier 2 plan, implement, independent review; 30-50 tasks stratified by files touched (1-2, 3-5, 6+) and type; log accept rate, tokens, minutes, diff size, out-of-scope edits.
2. Router test: a cheap scout estimates files touched, ambiguity and parallelizability; compare always-heavy, always-light and routed on cost per accepted task.
3. Multi-agent split test: independent-module vs sequential large tasks, single thread vs orchestrator plus subagents.
