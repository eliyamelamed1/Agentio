# 0043 A flow mirrors its state, answers and claim into one public comment on its GitHub issue

- **Decision:** Each flow keeps one marked 'Flow state' comment on its issue: step, PR, mode, approvals, answers, decision summary; a new flow on that issue reads it into RESUME.md and reuses it.; Claim (Claimed by + assignee) only while building, freed on finish/stop or after 3 h unchanged; label follows the step; hourly drift check; board on GitHub Pages from an Action.; Exception to 0025: on by default. Off with flow.issueMirror false (project or home) or AGENTIO_ISSUE_MIRROR=0; github.com origin with push only; lines scrubbed; own comments trusted only.
- **Why:** If an agent stops, any other agent must continue from the issue alone; the owner answers once and sees every task's step on the board without asking.
- **Rejected:** Keep the state only in .flow/ on the machine (lost with the container, invisible to other agents).; A claude.ai artifact board synced from a database (needs republishing; the owner ruled no rebuilds).; A restore command that jumps a new flow to the old step (the new flow starts at the interview, prefilled).
- **Date:** 2026-12-17
