# Research notes: clarifying questions, result presentation, steering

Collected 2026-12-20 by a research subagent (7 web searches; mostly search-result summaries, full papers not opened; items marked preprint were not verified against the paper). Raw material for the final report; nothing here is a test result of ours.

| Source | Year | URL | Finding | Strength |
|---|---|---|---|---|
| ClarifyGPT | 2023 | https://arxiv.org/abs/2310.10996 | Asks questions when sampled solutions disagree; GPT-4 Pass@1 on MBPP-sanitized 70.96% to 80.80%; about +11.5% on average over four benchmarks; simulated users plus 10 humans | Medium, function-level |
| Ambig-SWE | 2025 | https://arxiv.org/abs/2502.13069 | Underspecified SWE-bench Verified with simulated user: interaction improves performance up to 74%; models default to not asking and cannot tell vague from clear | Medium-high; vague issues are synthetic |
| Asking What Matters | 2026 | https://arxiv.org/pdf/2604.14624 | Single-turn clarification, 700 underspecified SWE instances; excess questions waste user effort without helping | Medium, preprint |
| ClarifyCoder | 2025 | https://arxiv.org/html/2504.16331v2 | Fine-tuning raised clarification-seeking 24% to 63% while keeping coding ability | Medium |
| METR developer RCT | 2025 | https://arxiv.org/pdf/2507.09089 | 16 experienced devs, 246 tasks: 19% slower with AI, believed 20% faster | High internally, narrow |
| Anthropic, Measuring agent autonomy | 2026 | https://www.anthropic.com/research/measuring-agent-autonomy | Auto-approve rises from about 20% to over 40% of sessions with experience, and experienced users also interrupt more; on hard tasks Claude Code asks more than twice as often as humans interrupt | Medium, observational |
| Explainable AI and trust in AI code review | 2026 | https://arxiv.org/pdf/2607.24601 | n=34: fullest explanations gave highest trust, moderate gave highest agreement (89%); most elaborate led to more rejections | Low-medium, preprint |
| Berkeley MIMS "Ask or After" | 2026 | https://www.ischool.berkeley.edu/programs/mims/projects/2026/ask-or-after-clarification-timing-and-user-experience-generative-ai | Asking before vs after first output: no significant UX difference overall | Low |
| LLM-as-judge in SE | 2025-26 | https://arxiv.org/pdf/2502.06193 , https://arxiv.org/pdf/2602.13377 | Most LLM-judge benchmarks do not report correlation with human experts; recommend a human-rated calibration set | Medium |

## Conclusions (with confidence)
1. Clarification matters when the spec is underspecified; near zero effect on clear tasks. Medium (synthetic ambiguity, simulated users).
2. Ask few questions, only about missing decisions. Working heuristic 3-5, gated on a disagreement signal. Low-medium; no empirical "right number".
3. Asking and stopping are different: steering is part of oversight, not a fallback. Medium, observational.
4. Presentation changes trust more than correctness; self-reported usefulness is unreliable (METR perception gap). Medium for the gap, low for explanation detail.
5. No study found on whether a report/page design helps catch defects faster: any claim is a hypothesis.
6. Code quality is not the only lever, but no head-to-head effect sizes found. Low.

## Suggested experiments
1. Planted-defect review test: seeded subtle defects, same diff rendered raw / current summary / structured page (decisions, assumptions, unverified, risky hunks); measure catch rate, time, false alarms.
2. Question-count sweep: 0, 2, 4, 8 questions with a simulated user holding the full spec; score hidden-requirement hit rate.
3. Cheap report-quality proxy: LLM judge answers fixed questions from the report only, checked against the real diff; calibrate against 20-30 human ratings (Spearman) first. Steering proxy: mid-task corrections per task and turns until one takes effect.
