'use strict';
const TMP = require('./tmp.js');
// docs/decisions/: the kit's own decision records (plans are not kept, decisions are). One short file per decision and a
// generated INDEX.md that a test keeps current.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'docs', 'decisions');
const D = require(path.join(ROOT, 'scripts', 'decisions.js'));
const read = (f) => fs.readFileSync(f, 'utf8');
const OLD_ROLES = ['backend-engineer', 'ceo', 'codebase-owner', 'cto', 'definition-checker', 'frontend-engineer', 'kit-keeper', 'knowledge-lead',
  'miss-investigator', 'orchestrator', 'product', 'project-manager', 'qa-explorer', 'quality-lead', 'research-auditor', 'researcher',
  'staging-patrol', 'tester', 'token-keeper', 'ui-ux-designer', 'user-advocate', 'ux-researcher'];

test('The nineteen kit decisions are recorded, one short file each: Decision, Why, Rejected, Date', () => {
  const recs = D.list(DIR);
  assert.equal(recs.length, 21, recs.map((r) => r.file).join());
  assert.deepEqual(recs.map((r) => r.id), ['0001', '0002', '0003', '0004', '0005', '0006', '0007', '0008', '0009', '0010', '0011', '0012', '0013', '0014', '0015', '0016', '0017', '0018', '0019', '0020', '0021']);
  for (const r of recs) {
    const head = read(path.join(DIR, r.file)).split(/^## /m)[0].trim().split('\n');
    assert.ok(head.length >= 5 && head.length <= 10, r.file + ': ' + head.length + ' lines before the first ## section');
    for (const k of ['Decision', 'Why', 'Rejected', 'Date']) assert.match(head.join('\n'), new RegExp('^- \\*\\*' + k + ':\\*\\* \\S', 'm'), r.file + ' ' + k);
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/, r.file);
  }
  assert.deepEqual(D.check(DIR), []);
});
test('Each record says what the repo shows: the subject of every decision is in its title', () => {
  const t = D.list(DIR).map((r) => r.title.toLowerCase());
  const want = [/home repo/, /guard.*seal|two layers/, /receipt/, /rules ok|switch.*off/, /independence|agent id/, /plans.*decisions/, /skills.*sub-agents/, /context budget/, /factory.*opt-in.*cards.*files/, /weekly check.*kit/];
  want.forEach((re, i) => assert.match(t[i], re, 'record ' + (i + 1) + ': ' + t[i]));
});
test('Record 7 carries the migration table: every one of the 22 old roles has a line saying where its content went', () => {
  const r = D.list(DIR).find((x) => x.id === '0007'); const text = read(path.join(DIR, r.file));
  for (const n of OLD_ROLES) assert.match(text, new RegExp('^\\| ' + n + ' \\| \\S', 'm'), n);
});
test('INDEX.md is generated from the records and current; a new record without its index line fails the check', () => {
  assert.equal(read(path.join(DIR, 'INDEX.md')), D.indexText(D.list(DIR)));
  const d = TMP.make('decisions-');
  for (const f of fs.readdirSync(DIR)) fs.copyFileSync(path.join(DIR, f), path.join(d, f));
  assert.deepEqual(D.check(d), []);
  fs.writeFileSync(path.join(d, '0011-a-new-one.md'), '# 0011 A new one\n\n- **Decision:** x.\n- **Why:** y.\n- **Rejected:** z.\n- **Date:** 2026-12-06\n');
  assert.match(D.check(d).join('\n'), /INDEX\.md is out of date/);
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'decisions.js'), ...a, d], { encoding: 'utf8' });
  assert.equal(run('--check').status, 1); assert.equal(run('--write').status, 0); assert.equal(run('--check').status, 0, 'fixed by --write');
  fs.writeFileSync(path.join(d, '0012-bad.md'), '# 0012 Bad\n\n- **Decision:** only this.\n');
  assert.match(D.check(d).join('\n'), /0012-bad\.md: needs .*Why/);
});
test('docs/decisions/README.md says the format in at most 10 lines; the root README points to the folder', () => {
  const r = read(path.join(DIR, 'README.md')).trim().split('\n'); assert.ok(r.length <= 10, r.length + ' lines');
  assert.match(r.join('\n'), /Decision.*Why.*Rejected.*Date/s); assert.match(r.join('\n'), /node scripts\/decisions\.js --write/);
  assert.match(read(path.join(ROOT, 'README.md')), /\]\(docs\/decisions\/\)/);
});
