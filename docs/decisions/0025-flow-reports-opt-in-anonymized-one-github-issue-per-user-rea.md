# 0025 Flow reports: opt-in, anonymized, one GitHub issue per user, read only from trusted users

- **Decision:** Every flow saves its full record locally, texts included; nothing leaves the machine until the user types flow report on (or flow report numbers).; A report is one comment in the user's own Flow reports issue, sent with the GitHub tool's own sign-in. Never sent: code, file names, the project's name. Only the user's switch picks the destination.; The reader counts only reports by users on docs/flow-reports/trusted.json, parses numbers only, and no agent reads a report's text.
- **Why:** The kit needs real data on where flows lose time and whether its pages read well, from more than one machine, without a server, a token or a privacy risk for a small circle of users.
- **Rejected:** A server or a stored token: more to run and to leak; Sending by default, or a project's config choosing the destination; Counting reports of any GitHub user: anyone can comment on a public issue
- **Date:** 2026-12-15
