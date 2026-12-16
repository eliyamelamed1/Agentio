# guides

Question it answers: how do we do things here?

Each guide is `src/guides/<name>/SKILL.md` (plus support files), written for any project. `INDEX.md` lists them (generated: `node src/guides/lib.js --write`; `--check` fails when it is stale).

- **Tag.** Every guide says `applies: any task` or `applies: code only` in its frontmatter. A research task, or any task that is not a feature, bug or refactor, loads only `any task` guides (`node src/guides/lib.js --for research`).
- **Values.** A fact that differs per project is written `{{config.<path>}}` and comes from `agentio.config.json` (for example `{{config.commands.test}}`). A value set to `null` shows as `(not set in agentio.config.json: <path>)`; a key that does not exist is an error.
- **Install.** `node install.js` puts each guide in `<repo>/.claude/skills/<name>/`, filled in with that repo's config. `node install.js --home` copies them with the tokens left in, plus one header line, because projects inside a home differ. `--home --check` covers them.
- **No private facts.** `node src/scripts/facts-scan.js` (also a test) fails on a private app name, ticket key, personal name, private path or Hebrew letters in any shipped file. Exceptions live in `src/scripts/facts-allow.json`, each with a reason.
- **Improving a guide** is normal: edit the `.md`, run `node src/guides/lib.js --write`, then `node install.js --home`. Only `src/guides/lib.js` is a protected kit file.

New guide: a folder with `SKILL.md`, frontmatter `name` (= folder), `description` (one line, starts with "Use when", under 200 characters), `applies`. Keep all descriptions together under 4,000 characters: they load in every session.
