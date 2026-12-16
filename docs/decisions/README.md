# Decisions

The kit's own decision records: what was decided about Agentio itself, and why. Plans are not kept; decisions are (0006).

- One file per decision: `NNNN-short-name.md`, a `# NNNN Title` line, then four lines:
  `- **Decision:**` · `- **Why:**` · `- **Rejected:**` · `- **Date:** YYYY-MM-DD`. At most 10 lines before any `##` section.
- A changed decision gets a new record; the old one says `Superseded by NNNN` and stays.
- [INDEX.md](INDEX.md) is generated: `node src/scripts/decisions.js --write`; `--check` (and a test) fails when it is stale.
- Generic wording only: no project, person or company names (`node src/scripts/facts-scan.js`).
