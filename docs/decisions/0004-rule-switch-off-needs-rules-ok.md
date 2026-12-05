# 0004 Switching a rule off needs the user's `rules ok`

- **Decision:** A generic rule is switched off per project in `agentio.config.json`, but the switch-off counts only after the user says `rules ok`; until then the rule stays on and every prompt says so. An agent write that turns a rule off is blocked; the flow's own rules cannot be switched off.
- **Why:** The config is a file the agent can edit; the result is checked, not the edit, so no shell spelling gets around it.
- **Rejected:** Trusting the config file as written (an agent could switch off the rule that stops it); no per-project switch at all (some rules do not fit some projects).
- **Date:** 2026-12-05
