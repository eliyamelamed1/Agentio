# 0057 No code reviewer by default

- **Decision:** The flow no longer spawns `codebase-owner` before `done`; it runs the changed tests, reads its own diff and runs the result. The reviewer stays for when the owner asks.
- **Why:** On the same code, review and fix moved the blind score by -0.04 (95% CI -1.6 to +1.7) against the +5 the rule asked; it cost more than building, and agents told to spawn it often did not.
- **Rejected:** keeping it at tier 2 (no measured gain); an Opus reviewer (more cost for a gain not shown).
- **Date:** 2026-12-21
- **Status:** Approved
- **Depth:** docs/research/review-ablation-2026-12-21/README.md

## Decisions

- It found 33 of 33 planted bugs and real latent bugs in 5 of 24 builds: capable, but not raising quality as judged.
- Next steps to test the same way: the result run, the interview and plan, `user-advocate`.
