# 0055 The kit's own repo turns on update-design-log

- **Decision:** `agentio.config.json` lists `update-design-log` under `vendor`; design logs land in this repo until the owner adds another.
- **Why:** The owner wants each session's decisions written down here; the skill turns a pasted discussion into a log entry.
- **Rejected:** Keeping the kit's config opted into nothing (the old test); editing the vendored skill to our paths (vendored skills stay unedited).
- **Date:** 2026-12-21
- **Status:** Approved
- **Depth:** src/vendor/orrozen/SOURCE.md

## Decisions

- Always-loaded budget raised 6800 to 7000: the skill's description adds 356 characters (total 6929).
- Test "kit's own config opts into nothing" now pins `["update-design-log"]`.
- Level 1 cost test: with opted-in vendor skills, the home copy may exceed what a plain install ships.
