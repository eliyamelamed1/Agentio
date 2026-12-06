---
name: factory
description: Cards, risk tiers and tracker sync on top of /flow. Use when the config enables the factory, or the user says card or backlog.
applies: any task
---

# factory

An add-on on top of `/flow`: a card goes in, the flow builds it, the stops decide, a decision record stays. Use it when the
project's `agentio.config.json` has `"factory": { "enabled": true }`, or the user talks about a card or the backlog. Off, the
commands refuse and plain `/flow` runs as always. The flow skill holds the phases; this file only adds the card.

`FACTORY` = `node .claude/factory/cli.js` (in a home add `--project <name>`).

## The card's life

| status | means | set by | the flow's stop |
|---|---|---|---|
| `intake` | being defined: round 0 from the sources, then question rounds | `FACTORY new "<title>"` | 1 · questions |
| `ready` | sections filled, tier set, acceptance testable, no open question | leaving the questions stop (`STATE next`), or `set <id> status ready` (the check must pass) | |
| `building` | plan approved; tier and acceptance kept in the flow state | the engine, on the user's ok on the plan page | 2 · plan |
| `gate-b` | the explain page waits for the user | the engine, entering explain | 3 · explain |
| `done` | the user approved the result | the engine, on the user's ok on the explain page (its receipt) | |
| `dropped` | given up, with the reason in the card | `FACTORY set <id> status dropped "<reason>"`, never while its flow is open | |

`building`, `gate-b` and `done` are the engine's: `set` refuses them, a card file edited to say one is put back on the next command
(one line), and `sync` sends one to the tracker only when the engine's receipts back it. Once the plan is approved the flow state's
tier is the truth: a card that says another is rewritten.

## Commands

`new "<title>"` · `list` · `show <id>` (with the model its kind or size picks) · `set <id> <field> <value>` (title, tier, kind, size,
tracker; status: intake, ready or dropped only; validated) · `check <id>` · `start <id>` (opens the flow: type from the card's kind; a card with no risk tier
is refused) · `status` · `sync` (sends waiting status changes to the tracker) · `weekly-check done|failed|status`.

## Intake: the questions stop

1. `FACTORY new`, then fill the card from what the sources already answer: the code, the project's `docs/decisions/INDEX.md`,
   the card. Set `tier` from `risk-tiers.md` (the highest row that matches) and `kind`/`size`.
2. Spawn `definition-checker` to score the card against `rubric.md` (fresh: the user's words and the card, not your reasoning).
3. `FACTORY start <id>`. On the questions page ask only what the sources and the score left open; add
   `"understanding": { "score", "bar", "unknown" }` (the page shows it) and `"decided": [...]` (what the decisions index already
   settles: shown folded, never asked again). Each question's default is your proposal: the user agrees, picks another, or adds
   a note.
4. Write the answers into the card. Leaving the stop checks it (`FACTORY check <id>`); not ready means another round.
   Before the plan, a fresh `definition-checker` reads only the card and restates it in 3 lines (the read-back).

## Review and the explain stop

- The tier names the review lenses (`risk-tiers.md`): low = code; medium = code, security; high = code, security, second; the plan
  may add page. Each lens is its own record (`.flow/REVIEW.md`, `REVIEW-security.md`, `REVIEW-second.md`, `REVIEW-page.md`) by its
  own fresh agent with its own checklist (`review.md`); one agent never signs two, the builder none. `STATE next` names each missing
  or refused record. Weak mode (no agent ids) checks only headers and hashes.
- The explain page (`pages.md`) adds `acceptance`: every card line approved at the plan stop, `proven` true or false, and `how`;
  and `notVerified`. The page itself shows the approvals' receipts and the decision record.
- No tier skips the user's check: the explain page always waits for the user's ok (no auto-pass; a config key for it is ignored with a warning).

## Tracker

Optional: `factory.tracker` in agentio.config.json (`type`: `github`; `repo` ("owner/name"), `statusMap` (status → label, or `closed`), and the NAME of the
environment variable `tokenEnv`, default `GITHUB_TOKEN`). A token never goes in a file: a `token` key is refused at every command, and so is a
plain-http `apiUrl` (except localhost). Each status change waits on the card
(`trackerPending`); run `FACTORY sync` after each stop. A network failure is one warning line and a retry later, never a block.
