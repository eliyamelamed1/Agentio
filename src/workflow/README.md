# workflow

Question it answers: how does one task run?

The `/flow` skill (`skills/flow/SKILL.md`) and the core it drives (`src/core/`): interview and plan until the owner types `go`, then work alone to the end. Phases: interview, plan, build, ship. The one hook blocks only five things that cannot be undone (`src/core/safety.js`) and, before `go`, any change outside `docs/`.

Commands: `node src/core/cli.js start|tier|next|status|done`.

The old engine (sealing, scope rules, modes, the 234-item guide) was removed on 21 Dec; the tag `old-kit-2026-12-21` holds it. See `docs/rebuild-2026-12-21/MAP.md`.
