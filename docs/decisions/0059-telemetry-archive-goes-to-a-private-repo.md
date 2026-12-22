# 0059 The report archive goes to a private repo, one hashed file per project

- **Decision:** `cli.js send` ships `.agentio/reports.jsonl` (counts and medians, no text) to `telemetry.repo` as `reports/<hash of path and machine>.jsonl`; `improve.js --archive` proposes over all projects; with no repo set, nothing leaves the machine.
- **Why:** Issues 157 and 93 want the kit to learn from every project; numbers only keep the public repo and the owner's projects private.
- **Rejected:** posting to a public issue (decision 0025's report issue: public); raw traces (not needed for the improver's rules yet).
- **Date:** 2026-12-21
- **Status:** Approved
- **Depth:** src/core/send.js

## Decisions

- Same day, the owner's choice: the kit's own reports go to this repo, on a branch of their own (`telemetry`, never main or develop). They are public: counts and medians only, no text, no names, no paths.
