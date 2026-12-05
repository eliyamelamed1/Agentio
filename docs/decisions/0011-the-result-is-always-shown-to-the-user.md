# 0011 The result is always shown to the user; no auto-pass

- **Decision:** No setting, tier or card closes a flow at the explain stop: the engine closes a flow as done only with the user's approval of the explain page and its receipt in the flow state (an invariant of the state writer, factory on or off). `factory.autoPassLowestTier` is removed; a config that still has it gets one warning line and is otherwise ignored. Tier reviews are separate lens records (code, security, second; page when the plan adds it), each signed by a different fresh agent.
- **Why:** The agent could switch the auto-pass on with a script and then pass its own result past the user, even with an acceptance line not proven. The user's check of the result is the one stop that is never removed; a review counted by headers in one file let one agent stand in for three.
- **Rejected:** Keeping auto-pass behind a guard on the config file (a script can still write it); counting reviewers by headers in one REVIEW.md; letting the agent set a card's later statuses (building, gate-b, done) by hand.
- **Date:** 2026-12-05
