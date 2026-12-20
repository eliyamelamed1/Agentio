# Research notes: retros, lessons and persistent memory for coding agents

Collected 2026-12-20 by a research subagent via WebFetch (abstract or page level, not full papers; many IDs are 2026 preprints not cross-checked). Raw material for the final report; nothing here is a test result of ours.

| Source | Year | URL | Finding | Strength |
|---|---|---|---|---|
| Evaluating AGENTS.md (Gloaguen et al.) | 2026 | https://arxiv.org/abs/2602.11988 | Repo context files do not generally raise task success; over 20% more cost; agents follow them; overviews did not help; useful for non-standard practices | Moderate-high, abstract only |
| CTIM-Rover (ExpeL-style memory on AutoCodeRover) | 2025 | https://arxiv.org/html/2505.23422v1 | 40% with memory vs 42% without; memory-only 31%; median tokens ~10k to ~17.8k; unfiltered generic items distract | Moderate-low, 45 tasks |
| Hippo | 2026 | https://arxiv.org/abs/2610.24453 | Append-only memory helps first, then falls below no-memory; merging overlaps and adding applicability conditions fixed it with fewer items | Moderate, abstract only |
| DejaVuBench (excerpt only) | 2026 | https://arxiv.org/pdf/2612.10884 | Retained experience helped some models, nothing for others, hurt one | Low |
| DreamBench-SWE | 2026 | https://arxiv.org/abs/2608.20664 | Multi-session facts: any external memory beat none (21/180 vs 46-54% with memory); designs did not differ significantly; facts are task-specific, not process lessons | Moderate |
| Self-improving coding agents via behavioral rules | 2026 | https://huggingface.co/papers/2607.13091.md | Human-accepted review comments become IDed rules in a versioned file; no recurrence of 9 error classes over 74 exposures; ~6k tokens; no retirement process | Low, one team, no control |
| Agent Workflow Memory | 2024 | https://arxiv.org/abs/2409.07429 | +24.6% Mind2Web, +51.1% WebArena (relative); web navigation, not coding | Moderate |
| Claude Code memory docs | n/a | https://code.claude.com/docs/en/memory | CLAUDE.md and auto memory are context, not enforced; use a PreToolUse hook to block; concise specific instructions followed better; under ~200 lines; conflicting instructions may be picked arbitrarily; `/doctor prompt-audit` proposes edits only | Vendor guidance |
| Subtask-level memory for SWE agents (excerpt) | 2026 | https://arxiv.org/html/2602.21611v1 | +4.7 points Pass@1 on SWE-bench Verified | Low-moderate |

Missing: no controlled study found where a retro lesson written after task A cuts errors on a later task B for coding agents; Voyager and ExpeL papers not opened.

## Conclusions (with confidence)
1. Generic accumulated lessons and context files are not reliably beneficial on SWE tasks: no gain, higher cost. Medium-high.
2. Memory helps most for task-specific facts the agent cannot infer, or non-standard practices. Medium.
3. Prose lessons are advisory; guarantees need hooks. Our own case: "STATE ran too early, skipped red test run" repeated across consecutive flows. Medium-high on mechanism, one case.
4. Append-only lesson logs decay (stale, conflicting, noisy); fix by merging, scoping with conditions, pruning. Medium.
5. Short specific triggered rules are followed better than broad guidance. Low-medium.
6. Scheduled self-improvement: propose-only with human review is best supported; no evidence for safe auto-edit. Medium on direction, low on evidence.

## Suggested experiments
1. Replay test: 5 most-repeated lessons, 10+ fresh tasks per arm: no lesson / prose lesson / hook or test gate; measure recurrence, tokens, pass rate.
2. Bloat ablation: full lessons file vs pruned top-10 scoped by stage trigger vs none.
3. Scheduled proposer: weekly job clusters retros into candidate rules as a diff for approval; each rule gets ID, source, scope, expiry; flag rules unused for 4 weeks.
