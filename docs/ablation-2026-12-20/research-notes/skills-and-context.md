# Research notes: many skills, context load, context management

Collected 2026-12-20 by a research subagent. Some pages opened, others only as search summaries (marked snippet). The Claude Code context/subagent docs, Lost in the Middle and Anthropic's context-engineering post were not opened. Raw material for the final report; nothing here is a test result of ours.

| Source | Year | URL | Finding | Strength |
|---|---|---|---|---|
| Evaluating AGENTS.md | 2026 | https://arxiv.org/abs/2602.11988 | Context files do not generally raise success; over 20% more cost; overviews do not help; useful for non-standard practices | Medium-high, abstract only |
| SkillsBench | 2026 | https://arxiv.org/abs/2602.12670 | Curated skills +16pp on average; +4.5pp in software engineering, up to +51.9pp healthcare; 16 of 84 tasks got worse; self-generated skills -1.3pp | Medium, snippet, single non-peer-reviewed benchmark |
| Vercel, AGENTS.md outperforms skills | 2026 | https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals | Skill never invoked in 56% of cases; default skills 53% (= baseline); explicit "use the skill" 79%; compressed 8KB docs index in AGENTS.md 100% | Medium-low, vendor eval |
| TDS: session-start hook and skill firing | 2026 | https://towardsdatascience.com/a-session-start-hook-raised-claude-code-skill-firing-from-15-to-62/ | Hook telling the agent to check skills first: firing 15% to 62%; stronger descriptions about +5pp; near-miss prompts fired the target skill 0 of 972 | Low-medium, one blogger |
| Anthropic skill authoring best practices | current | https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices | SKILL.md under 500 lines; description up to 1,024 chars saying what and when; "potentially 100+" skills; build evals first with a no-skill baseline | High as guidance, no measured degradation curve |
| Anthropic advanced tool use | 2025 | https://www.anthropic.com/engineering/advanced-tool-use | 50+ MCP tools ~72K tokens of definitions; tool search ~8.7K; accuracy 49% to 74% (Opus 4); recommended at 10+ tools or over 10K tokens | Medium, vendor eval |
| RAG-MCP | 2025 | https://arxiv.org/abs/2505.03275 | Retrieving tools first: 43% vs 13.6% selection accuracy, over 50% fewer tokens; independent reimplementation found a smaller gap | Low-medium |
| Chroma, Context Rot | 2025 | https://www.trychroma.com/research/context-rot | Performance falls as input grows; one related distractor lowers accuracy | Medium, synthetic tasks |
| RULER | 2024 | https://arxiv.org/html/2404.06654v3 | Models passing needle-in-haystack still drop sharply with length; many claimed-32K models not effective at 32K | Medium-high, snippet |
| NoLiMa | 2025 | https://arxiv.org/html/2502.05167v3 | At 32K, 11 of 13 models reach only half their short-context score | Medium-high, snippet |
| Anthropic multi-agent research system | 2025 | https://www.anthropic.com/engineering/multi-agent-research-system | Lead plus subagents +90.2% on internal research eval; ~15x tokens; subagents have separate context, only final message returns | Medium, research not coding |

## Conclusions (with confidence)
1. Skills help when they carry knowledge the model lacks (specific procedures, non-standard conventions); generic process advice, repo overviews and self-written skills showed no benefit. Medium.
2. Triggering is the main weak point, not skill count: unaided firing 15% to about 60%; forced-check hooks or explicit instructions roughly doubled or tripled it. No published threshold for how many skills degrade selection. Overlapping descriptions are the likely risk. Medium-low.
3. Always-loaded instructions add cost and can distract; keep the always-on layer small and specific. Medium.
4. Retrieval/search beats loading everything once the library is large; ~35 skills with preloaded metadata is probably below that point. Medium.
5. Subagent isolation is a real quality win on breadth-heavy work but costly; no measured study of a dedicated context-manager agent for coding. Medium-low.
6. Do not trust a skill's value without an ablation; sources disagree. High.

## Suggested experiments
1. Per-skill with/without ablation: 3-5 tasks per skill, at least 3 runs each; start with the 5 most-used and the 5 most generic skills.
2. Triggering test: 10 should-fire and 10 near-miss prompts per skill, 3 runs each; compare current descriptions, explicit trigger phrases, and a session-start hook; find skill pairs that fire on the same prompt.
3. Context-size and isolation test: all 35 skills vs about 10, main-thread vs subagent exploration; record pass rate, tokens, wall time; use /context.
