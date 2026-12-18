'use strict';
// The research library's rules are said where an agent reads them: the research guide (look first, file the result), the
// research-auditor role, the weekly check and the knowledge map. One rule, in the existing lines, not a parallel text.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');
const section = (text, name) => flat((text.split(new RegExp('^## ' + name + '$', 'm'))[1] || '').split(/^## /m)[0]);

test('The research guide: the index first, reuse the main document, an overdue one is re-checked before use', () => {
  const look = section(read('src', 'guides', 'research', 'SKILL.md'), 'Look first');
  assert.match(look, /research index \(`docs\/research\/INDEX\.md` where it exists\)/, 'names the index, for a project that has one');
  assert.match(look, /index.*first/i);
  assert.match(look, /reuse.*main document/);
  assert.match(look, /review date.*overdue.*re-check its key claims.*before/, 'overdue means re-check before use');
});

test('The research guide: a topic that has a main document is updated or gets a sub-document, never a copy; filed by the format', () => {
  const file = section(read('src', 'guides', 'research', 'SKILL.md'), 'File the result');
  assert.match(file, /update.*main document.*or add a sub-document.*never a copy/i);
  assert.match(file, /Not verified/);
  assert.match(file, /research\.js --write.*where it exists/, 'the index is written by the script, where the project has it');
  assert.match(file, /marked replaced/); assert.match(file, /60 days/, 'the unused flag stays');
});

test('The tagged lines keep their tags: the eval cases still point at them', () => {
  const guide = read('src', 'guides', 'research', 'SKILL.md');
  assert.match(guide, /\[res-dated\]/); assert.match(guide, /\[res-gaps\]/);
  assert.match(read('src', 'team', 'roles', 'research-auditor.md'), /\[res-filed\]/);
});

test('The auditor checks a result is filed in the library: header, Summary, Not verified, a current index', () => {
  const role = flat(read('src', 'team', 'roles', 'research-auditor.md'));
  assert.match(role, /research\.js --check` where it exists: it names a missing header field, Summary or Not verified part, a second main document of a topic, and a stale index/);
});

test('The weekly check lists overdue research where the script exists', () => {
  const weekly = flat(read('src', 'factory', 'weekly-check', 'SKILL.md'));
  assert.match(weekly, /where `scripts\/research\.js` exists: run `node src\/scripts\/research\.js --overdue`/);
  assert.match(weekly, /REPORT ONLY/);
});

test('The knowledge map points to the library', () => {
  const map = read('docs', 'README.md');
  assert.match(map, /\[docs\/research\/\]\(research\/INDEX\.md\)/);
  assert.match(map, /node src\/scripts\/research\.js --write/);
});
