# 0001 Home repo, projects gitignored; single-repo install optional

- **Decision:** The kit is the folder you open Claude Code in (`node install.js --home`). Projects live in `projects/<name>/`, gitignored, each with its own flow, `.flow/` and config. Installing into one repo (`node install.js <repo>`) stays an option.
- **Why:** One committed `.claude/` works right after a clone, for every project at once; each project keeps its own remote.
- **Rejected:** Installing only into each repo's `.claude/` (every repo carries its own copy and drifts); a user-wide `~/.claude` install (fires in every folder and cannot be committed).
- **Date:** 2026-12-05
