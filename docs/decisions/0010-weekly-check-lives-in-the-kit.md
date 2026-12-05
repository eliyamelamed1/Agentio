# 0010 The weekly check lives in the kit and re-arms itself

- **Decision:** The weekly look at what is new for coding agents is a skill of the kit (`weekly-check`), report only. It remembers its last run out of the repo, per home; a rule on the user's prompt offers it in one line once it is due (default every 7 days), only with no flow open, at most once a day and once a session. "weekly skip" (or "skip weekly"), as the whole message, postpones it with a receipt; a failed run records nothing. Honest limit: `weekly-check done` is the agent's word; nothing proves the check ran.
- **Why:** The kit depends on details of the platform (hook events and fields, settings keys, how skills load) that change often; a check nobody runs is no check. A prompt line needs no scheduler and works offline; when nothing is due it adds no text, so the per-turn budget does not grow.
- **Rejected:** An outside scheduler or cron task (another moving part, runs with no one to read it); a check inside every flow (noise in the work); a reminder in the docs only (forgotten).
- **Date:** 2026-12-05
