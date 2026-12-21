---
name: factory
description: Cards, risk tiers and tracker sync on top of /flow. Use when the factory is enabled, or for a card or the backlog.
applies: any task
---

# factory

Cards, risk tiers and tracker sync. Use it when the project's `agentio.config.json` has `"factory": { "enabled": true }`, or the
user talks about a card or the backlog. Off, the commands refuse and a plain task runs as always. A card is one Markdown file in
`backlog/` (or `factory.cardsDir`); its status is a plain field on it. The task itself runs in the core (`src/core/README.md`):
one owner approval, then you work alone to the end.

`FACTORY` = `node .claude/factory/cli.js`.

## The card's life

| status | means | set by |
|---|---|---|
| `intake` | being defined: filled from the sources, then questions to the owner | `FACTORY new "<title>"` |
| `ready` | sections filled, tier set, acceptance testable, no open question | `set <id> status ready` (the check must pass) |
| `building` | approved; the core task is open for it | `FACTORY start <id>` |
| `done` | built, verified and shown to the owner | `set <id> status done` |
| `dropped` | given up, with the reason in the card | `set <id> status dropped "<reason>"` |

Every status change waits on the card for the tracker (`trackerPending`) until `sync` sends it.

## Commands

`new "<title>"` · `list` · `show <id>` (with the model its kind or size picks) · `set <id> <field> <value>` (title, status, tier, kind,
size, tracker; validated) · `check <id>` · `start <id>` (needs a risk tier and a passing check; runs
`core/cli.js start "<title>" --issue <id>`, so the task opens in build, already approved) · `status` · `sync` ·
`weekly-check done|failed|status`.

## Intake

1. `FACTORY new`, then fill the card from what the sources already answer: the code, the project's `docs/decisions/INDEX.md`,
   the card. Set `tier` from `risk-tiers.md` (the highest row that matches) and `kind`/`size`.
2. Spawn `definition-checker` to score the card against `rubric.md` (fresh: the owner's words and the card, not your reasoning).
3. Ask the owner only what the sources and the score left open; each question carries your proposal as its default.
4. Write the answers into the card, run `FACTORY check <id>`; not ready means another round. Then `FACTORY start <id>`.

## Review

The tier names the review lenses (`risk-tiers.md`): low = code; medium = code, security; high = code, security, second. Each lens
is its own fresh reviewer with its own checklist (`review.md`); the builder reviews none. The owner always checks the result:
no tier skips it (`autoPassLowestTier` is ignored with a warning).

## Tracker

Optional: `factory.tracker` in agentio.config.json (`type`: `jira`; `baseUrl`, `project`, `statusMap`, and the NAMES of the
environment variables `userEnv` / `tokenEnv`). A token never goes in a file: a `token` key is refused at every command, and so is a
plain-http `baseUrl` (except localhost). Run `FACTORY sync` after a status change. A network failure is one warning line and a
retry later, never a block.
