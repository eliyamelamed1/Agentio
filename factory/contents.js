#!/usr/bin/env node
'use strict';
// The contents table of factory/README.md: every file under factory/, what it is and where its idea came from. Generated, so a
// file with no line here fails the kit's tests: nothing ships undocumented.
//   node factory/contents.js            print the table
//   node factory/contents.js --write    put it in README.md (between the "contents" markers)
//   node factory/contents.js --check    exit 1 when README.md is stale or a file has no line
// Kit-only: not installed (it reads the README, which stays in the kit).
const fs = require('fs'); const path = require('path');
const FROM_TEAM = 'a working team\'s factory, made generic';
const ABOUT = {
  'README.md': ['This page: what the factory is, its contents', 'new'],
  'SKILL.md': ['The skill `factory`: card life cycle, commands, how cards map onto the three stops', FROM_TEAM],
  'rubric.md': ['The definition rubric the `definition-checker` scores (14 points, the understanding score and its bar)', 'a working team\'s intake rubric, made generic'],
  'risk-tiers.md': ['What each risk tier means, its review lenses (one record, one agent each)', 'a working team\'s risk tiers, made generic'],
  'cli.js': ['The commands: new, list, show, set, check, start, status, sync, weekly-check', 'new'],
  'lib.js': ['What the engine calls at each stop: start, leaving questions, plan ok, review, explain, done; tracker sync', 'a working team\'s gates, mapped onto the flow\'s stops'],
  'cards.js': ['Card files: parse, write, list, the readiness check (sections, tier, testable acceptance, open questions)', 'a working team\'s task card, made generic'],
  'kit.js': ['Finds the engine (installed or in the sources) so the rest names no hook file', 'new'],
  'weekly.js': ['The weekly check\'s memory: due, offered, done, skipped; per home; and the list of what the kit depends on', 'new (the user asked for it in the kit)'],
  'contents.js': ['Generates this table (kit-only, not installed)', 'new'],
  'templates/card.md': ['The empty card: frontmatter and the five sections', 'a working team\'s task card, made generic'],
  'templates/risk-tiers.json': ['The tiers as data: names, what each takes, its review lenses; overridable per project', 'a working team\'s risk tiers, made generic'],
  'trackers/index.js': ['The tracker adapter: create, update, link; picks none, jira or github', 'new'],
  'trackers/github.js': ['GitHub: issues over REST (create, read, comment, close); the board "Agentio flow" and its 7 columns over GraphQL', 'new'],
  'trackers/none.js': ['The default: files only, nothing sent', 'new'],
  'trackers/jira.js': ['Jira Cloud: create a ticket, move it through the transition to the mapped status', 'a working team\'s ticket-moving script, made generic'],
  'weekly-check/SKILL.md': ['The skill `weekly-check`: what is new for coding agents, what the kit should change; report only', 'new (the user asked for it in the kit)'],
  'weekly-check/sources.json': ['What the weekly check reads, primary sources first; editable', 'new'],
  'weekly-check/depends-on.md': ['What the kit\'s code reads from Claude Code; a test keeps it in step with the code', 'new'],
};
const README = path.join(__dirname, 'README.md'); const MARK = /(<!-- contents -->\n)[\s\S]*?(<!-- \/contents -->)/;
/** Every file under factory/, with "/". */
function files(rel, acc) {
  const out = acc || []; const dir = path.join(__dirname, rel || '');
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) files(r, out); else out.push(r);
  }
  return out;
}
const undocumented = () => files().filter((f) => !ABOUT[f]).concat(Object.keys(ABOUT).filter((f) => !files().includes(f)).map((f) => f + ' (listed, but gone)'));
const table = () => '| file | what | idea from |\n|---|---|---|\n' + files().map((f) => '| `' + f + '` | ' + (ABOUT[f] || ['(no line yet)', ''])[0] + ' | ' + (ABOUT[f] || ['', '?'])[1] + ' |').join('\n') + '\n';
const current = () => { const m = MARK.exec(fs.readFileSync(README, 'utf8')); return !!m && m[0] === m[1] + table() + m[2]; };
/** What `node factory/contents.js --check` reads (scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node factory/contents.js --check', reads: ['factory'] };
module.exports = { CHECKED, files: () => files(), table, current, undocumented };

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a.includes('--write')) { fs.writeFileSync(README, fs.readFileSync(README, 'utf8').replace(MARK, (all, x, y) => x + table() + y)); console.log('factory/README.md: contents written.'); }
  else if (a.includes('--check')) { const u = undocumented(); if (u.length || !current()) { console.error((u.length ? 'No line in factory/contents.js for: ' + u.join(', ') + '\n' : '') + 'Run: node factory/contents.js --write'); process.exit(1); } console.log('factory/README.md contents are current.'); }
  else process.stdout.write(table());
}
