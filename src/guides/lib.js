#!/usr/bin/env node
'use strict';
// Guides: list them, read their frontmatter, pick the ones that fit a task, fill in the project's values, keep INDEX.md true.
//   node src/guides/lib.js            list the guides
//   node src/guides/lib.js --for <task-type>   the guides a task of that type loads
//   node src/guides/lib.js --write    rewrite INDEX.md
//   node src/guides/lib.js --check [dir]       exit 1 when INDEX.md is stale or a guide is invalid
// Offline, no dependencies, Node 18+. install.js loads this file, so it is a protected kit file.
const fs = require('fs'); const path = require('path');

const GUIDES_DIR = __dirname;
const TAGS = ['any task', 'code only'];
const CODE_TASKS = ['feature', 'bug', 'refactor']; // every other task kind (research, writing, a decision ...) loads "any task" guides only
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TOKEN = /\{\{config\.([A-Za-z0-9_.]+)\}\}/g;
/** The one line a home install puts right after the frontmatter of each guide. It has no real token in it (the dots are a "…"). */
const HOME_HEADER = 'Values written as `{{config.…}}` in this guide come from the current project\'s `agentio.config.json`.';

/** Skill names the kit itself uses: flow, flow-chat, and every folder under workflow/skills. A guide with one of them would shadow or be shadowed by a kit skill. */
function reservedNames() {
  const dir = path.join(__dirname, '..', 'workflow', 'skills'); let own = [];
  try { own = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch (e) { /* no kit folder */ }
  return Array.from(new Set(['flow', 'flow-chat', 'factory', 'weekly-check', 'evals'].concat(own)));
}
/** { meta, body, end } of a file with `---` frontmatter of `key: value` lines. `end` is where the body starts. */
function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!m) return { meta: {}, body: text, end: 0 };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const k = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (k) meta[k[1]] = k[2].trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  return { meta, body: text.slice(m[0].length), end: m[0].length };
}

/** Every folder under dir that holds a SKILL.md, sorted by name. */
function listGuides(dir) {
  dir = dir || GUIDES_DIR; const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, e.name, 'SKILL.md');
    if (!e.isDirectory() || !fs.existsSync(file)) continue;
    const meta = parse(fs.readFileSync(file, 'utf8')).meta;
    out.push({ name: e.name, dir: path.join(dir, e.name), file, meta, applies: meta.applies, description: meta.description || '' });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : 1));
}
/** Every file of one guide, relative with forward slashes (SKILL.md and its support files). */
function guideFiles(g) {
  const acc = [];
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(g.dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(r); else acc.push(r);
    }
  })('');
  return acc;
}
/** The guides a task of this type loads: a code task all of them, any other kind only the "any task" ones. */
function guidesFor(taskType, dir) {
  const all = listGuides(dir);
  return CODE_TASKS.includes(taskType) ? all : all.filter((g) => g.applies === 'any task');
}

/** The config keys a text uses, in order of first use. */
function tokens(text) { return Array.from(new Set(Array.from(text.matchAll(TOKEN), (m) => m[1]))); }
function lookup(obj, key) {
  let cur = obj;
  for (const p of key.split('.')) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, p)) return { found: false };
    cur = cur[p];
  }
  return { found: true, value: cur };
}
/** Replaces each {{config.a.b}} with that value. A key the config does not have throws and names it, unless opts.known (the example
 *  config) has it: then the project simply did not set it. A value of null says so in plain words. */
function render(text, config, opts) {
  const known = opts && opts.known;
  return text.replace(TOKEN, (all, key) => {
    let r = lookup(config, key);
    if (!r.found && known && lookup(known, key).found) r = { found: true, value: null };
    if (!r.found) throw new Error('Unknown config key in a guide: ' + key + ' (agentio.config.json has no "' + key + '")');
    if (r.value === null) return '(not set in agentio.config.json: ' + key + ')';
    if (typeof r.value === 'object') throw new Error('Config key ' + key + ' is a section, not one value');
    return String(r.value);
  });
}
/** A guide file as a repo install writes it: the project's values filled in. */
function repoCopy(text, config, known) { return render(text, config, { known }); }
/** A guide file as a home install writes it: tokens kept, one header line after the frontmatter. Files with no frontmatter are untouched.
 *  A role (team/roles) passes its own header line, worded for a role. */
function homeCopy(text, header) {
  const p = parse(text);
  return p.end ? text.slice(0, p.end) + (header || HOME_HEADER) + '\n\n' + p.body : text;
}

const esc = (s) => s.replace(/\|/g, '\\|');
/** INDEX.md: one row per guide. Generated; `--check` fails when the file differs. */
function indexText(guides) {
  return '# Guides\n\nGenerated by `node src/guides/lib.js --write`; do not edit by hand. `any task` guides load for every task kind, `code only` ones for feature, bug and refactor tasks.\n\n'
    + '| name | applies | when to use |\n|---|---|---|\n'
    + guides.map((g) => '| ' + g.name + ' | ' + g.applies + ' | ' + esc(g.description) + ' |').join('\n') + '\n';
}
/** Problems with each guide's frontmatter, then with INDEX.md. */
function checkIndex(dir) {
  dir = dir || GUIDES_DIR; const problems = []; const guides = listGuides(dir);
  for (const g of guides) {
    if (g.meta.name !== g.name) problems.push(g.name + ': name in the frontmatter is "' + g.meta.name + '", must be the folder name');
    if (reservedNames().includes(g.name)) problems.push(g.name + ': this name is already used by a skill of the kit (flow, flow-chat, factory, weekly-check or a folder under workflow/skills); rename the guide');
    if (!NAME.test(g.name)) problems.push(g.name + ': name must be lower-case words joined by hyphens');
    if (!TAGS.includes(g.applies)) problems.push(g.name + ': applies must be "any task" or "code only", got "' + (g.applies || '') + '"');
    if (!g.description || g.description.length >= 200) problems.push(g.name + ': description must be one line under 200 characters (' + g.description.length + ')');
  }
  const index = path.join(dir, 'INDEX.md');
  const have = fs.existsSync(index) ? fs.readFileSync(index, 'utf8') : null;
  if (have !== indexText(guides)) problems.push('INDEX.md is ' + (have === null ? 'missing' : 'out of date') + ': run node src/guides/lib.js --write');
  return { ok: !problems.length, problems, expected: indexText(guides) };
}

/** What `node src/guides/lib.js --check` reads (scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node src/guides/lib.js --check', reads: ['src/guides'] };
module.exports = { CHECKED, reservedNames, GUIDES_DIR, TAGS, CODE_TASKS, HOME_HEADER, parse, listGuides, guideFiles, guidesFor, tokens, lookup, render, repoCopy, homeCopy, indexText, checkIndex };

if (require.main === module) {
  const a = process.argv.slice(2); const forAt = a.indexOf('--for');
  const given = a.find((x, i) => !x.startsWith('--') && i !== (forAt < 0 ? -1 : forAt + 1)); // the folder, not the task type after --for
  const dir = given ? path.resolve(given) : GUIDES_DIR;
  if (a.includes('--write')) { fs.writeFileSync(path.join(dir, 'INDEX.md'), indexText(listGuides(dir))); console.log('INDEX.md written (' + listGuides(dir).length + ' guides).'); }
  else if (a.includes('--check')) {
    const r = checkIndex(dir);
    if (!r.ok) { console.error(r.problems.join('\n')); process.exit(1); }
    console.log('Guides OK: ' + listGuides(dir).length + ' guides, INDEX.md is current.');
  } else {
    const list = a.includes('--for') ? guidesFor(a[a.indexOf('--for') + 1], dir) : listGuides(dir);
    for (const g of list) console.log(g.name + ' · ' + g.applies + ' · ' + g.description);
  }
}
