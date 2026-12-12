# 0022 The flow calls the user three times; a mid-flow change is a replan; the agent marks its pick

- **Decision:** A failed review gets 4 rounds and then leads the result page; red checks get 6 fix rounds with the cause written down from round 3; only checks still red after that call the user.; A change the user asks for mid-flow updates the plan in the same flow (STATE replan, one ok); in a home the installed-copy check waits for the open flow's own plan files.; Every interview option says what it gives and costs and the agent marks its pick; nothing is pre-selected. The Stop hook checks every reply against the ADHD rules.
- **Why:** The owner was called in the middle of flows for things the agent could do itself, could not tell what an interview option meant for them, and got lost in long replies. This reverses 'after 2 rounds ask the user' and 'no recommendation on the questions page'.
- **Rejected:** Calling the user when a file is missing from the plan: plans list whole folders and the critic checks each task's files.; GitHub Issues as a tracker: dropped by the owner; the half-built code was removed.; Running the installer in the middle of a flow: the live hooks still change only after the final approval.
- **Date:** 2026-12-09

## Amended later

Amended by 0024 (the loose way): a failed review is fixed in place for 2 review rounds; checks run at the gates, not at every turn end, and red after the fix tries leads the result page; a mid-flow change is shown at once, with no critic rounds, for one ok. The strict way keeps this record as written.
