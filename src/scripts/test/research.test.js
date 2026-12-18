'use strict';
const TMP = require('../../../test/tmp.js');
// docs/research/: the research library. One document per topic with a header the script reads, and a generated INDEX.md that
// this test keeps current on GitHub (a stale index or a malformed document fails here).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const DIR = path.join(ROOT, 'docs', 'research');
const SCRIPT = path.join(ROOT, 'src', 'scripts', 'research.js');
const R = require(SCRIPT);
const read = (f) => fs.readFileSync(f, 'utf8');

/** A valid document; `over` replaces header fields (null drops one), `cut` removes a section by its heading. */
function doc(over = {}, cut = null) {
  const head = { Question: 'Does a rule help?', Date: '2026-12-01', 'Review by': '2027-02-20', Confidence: 'medium', Status: 'current', Supports: 'decision 0029', Run: 'unknown', ...over };
  const sections = [['Summary', 'It helps a little.'], ['Findings', '- **F1** Seven of 216 blocks were real. Source: the log, 2026-12-14, trust high.'], ['Conclusion', 'Keep few rules.'], ['Not verified', 'none']];
  return '# A title\n\n' + Object.entries(head).filter(([, v]) => v !== null).map(([k, v]) => '- **' + k + ':** ' + v).join('\n') + '\n\n'
    + sections.filter(([h]) => h !== cut).map(([h, b]) => '## ' + h + '\n\n' + b + '\n').join('\n');
}
/** A temp library holding the given files, its INDEX.md written from them. */
function lib(files) {
  const d = TMP.make('research-');
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(d, f), text);
  fs.writeFileSync(path.join(d, 'INDEX.md'), R.indexText(R.list(d)));
  return d;
}
const run = (...a) => cp.spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8' });

test('A well-formed document passes; README.md, INDEX.md and files that are not .md are not documents', () => {
  const d = lib({ 'rules-2026-12-01.md': doc(), 'README.md': 'How to write one.\n', 'rules-2026-12-01.json': '{}' });
  assert.deepEqual(R.list(d).map((r) => r.file), ['rules-2026-12-01.md']);
  assert.deepEqual(R.check(d), []);
  assert.equal(run('--check', d).status, 0);
});

test('A missing header field, Summary or Not verified part: the check names the file and the part', () => {
  for (const k of ['Question', 'Date', 'Review by', 'Confidence', 'Status', 'Supports', 'Run']) {
    const p = R.check(lib({ 'a.md': doc({ [k]: null }) })).join('\n');
    assert.match(p, new RegExp('a\\.md: .*' + k), k + ': ' + p);
  }
  for (const h of ['Summary', 'Findings', 'Conclusion', 'Not verified']) {
    const p = R.check(lib({ 'a.md': doc({}, h) })).join('\n');
    assert.match(p, new RegExp('a\\.md: .*' + h), h + ': ' + p);
  }
  const d = lib({ 'a.md': doc({ Run: null }) }); const r = run('--check', d);
  assert.equal(r.status, 1); assert.match(r.stderr, /a\.md: .*Run/);
});

test('Summary comes first and is not empty; findings carry F-numbers; Not verified says something', () => {
  const late = doc().replace('## Summary\n\nIt helps a little.\n\n', '').replace('## Not verified', '## Summary\n\nIt helps a little.\n\n## Not verified');
  assert.match(R.check(lib({ 'a.md': late })).join('\n'), /a\.md: .*Summary.*first/);
  assert.match(R.check(lib({ 'a.md': doc().replace('It helps a little.', '') })).join('\n'), /a\.md: .*Summary.*empty/);
  assert.match(R.check(lib({ 'a.md': doc().replace('- **F1** ', '- ') })).join('\n'), /a\.md: .*F1/);
  assert.match(R.check(lib({ 'a.md': doc().replace(/none\n$/, '') })).join('\n'), /a\.md: .*Not verified.*empty/);
});

test('The review date is a real date, not before the document date and at most 90 days after it; a shorter one is fine', () => {
  assert.deepEqual(R.check(lib({ 'a.md': doc({ 'Review by': '2027-03-01' }) })), [], 'day 90');
  assert.deepEqual(R.check(lib({ 'a.md': doc({ 'Review by': '2026-12-15' }) })), [], 'shortened');
  assert.match(R.check(lib({ 'a.md': doc({ 'Review by': '2027-03-02' }) })).join('\n'), /a\.md: .*Review by.*90 days/);
  assert.match(R.check(lib({ 'a.md': doc({ 'Review by': '2026-11-30' }) })).join('\n'), /a\.md: .*Review by/);
  assert.match(R.check(lib({ 'a.md': doc({ Date: '2026-13-45' }) })).join('\n'), /a\.md: .*Date/);
  assert.match(R.check(lib({ 'a.md': doc({ Confidence: 'sure' }) })).join('\n'), /a\.md: .*Confidence/);
});

test('One main document per topic; a sub-document names a real main document; a replaced one names a real file', () => {
  const two = R.check(lib({ 'rules-2026-12-01.md': doc(), 'rules-2026-12-09.md': doc({ Question: 'Another?' }) })).join('\n');
  assert.match(two, /rules-2026-12-09\.md: .*same topic.*rules-2026-12-01\.md/);
  assert.deepEqual(R.check(lib({ 'rules-2026-12-01.md': doc(), 'rules-2026-12-09.md': doc({ Question: 'Another?', Updates: 'rules-2026-12-01.md' }) })), [], 'a sub-document is not a copy');
  assert.deepEqual(R.check(lib({ 'rules-2026-12-01.md': doc({ Status: 'replaced by rules-2026-12-09.md' }), 'rules-2026-12-09.md': doc({ Question: 'Another?' }) })), [], 'a replaced one is not a second main');
  assert.match(R.check(lib({ 'a.md': doc({ Updates: 'gone.md' }) })).join('\n'), /a\.md: .*Updates.*gone\.md/);
  assert.match(R.check(lib({ 'a.md': doc(), 'b.md': doc({ Question: 'B?', Updates: 'a.md' }), 'c.md': doc({ Question: 'C?', Updates: 'b.md' }) })).join('\n'), /c\.md: .*Updates.*main document/);
  assert.match(R.check(lib({ 'a.md': doc({ Status: 'replaced by gone.md' }) })).join('\n'), /a\.md: .*Status.*gone\.md/);
  assert.match(R.check(lib({ 'a.md': doc({ Status: 'old' }) })).join('\n'), /a\.md: .*Status/);
});

test('INDEX.md is generated: a new document without its row fails the check, --write fixes it', () => {
  const d = lib({ 'a.md': doc() });
  fs.writeFileSync(path.join(d, 'b.md'), doc({ Question: 'A second | question?' }));
  assert.match(R.check(d).join('\n'), /INDEX\.md is out of date/);
  assert.equal(run('--check', d).status, 1);
  assert.equal(run('--write', d).status, 0); assert.equal(run('--check', d).status, 0, 'fixed by --write');
  const index = read(path.join(d, 'INDEX.md'));
  assert.match(index, /\[a\.md\]\(a\.md\)/); assert.match(index, /2027-02-20/); assert.match(index, /A second \\\| question\?/);
  assert.doesNotMatch(index.split('\n').filter((l) => l.startsWith('| [')).join('\n'), /overdue|fresh/i, 'the index stores the review date, never a status that a date alone would make stale');
});

test('A document past its review date is listed overdue for that day; overdue never fails the check', () => {
  const d = lib({ 'a.md': doc(), 'b.md': doc({ Question: 'B?', Date: '2026-12-10', 'Review by': '2026-12-20' }), 'c.md': doc({ Question: 'C?', 'Review by': '2026-12-05', Status: 'replaced by a.md' }) });
  assert.deepEqual(R.overdue(R.list(d), '2026-12-21').map((r) => r.file), ['b.md'], 'a replaced document is not re-checked');
  assert.deepEqual(R.overdue(R.list(d), '2026-12-20').map((r) => r.file), [], 'the review day itself is not late');
  const late = run('--overdue', '--today', '2027-06-01', d);
  assert.equal(late.status, 0); assert.match(late.stdout, /a\.md/); assert.match(late.stdout, /b\.md/); assert.doesNotMatch(late.stdout, /c\.md/);
  assert.match(run('--overdue', '--today', '2026-12-02', d).stdout, /No research is overdue/);
  const listed = run('--today', '2026-12-21', d).stdout;
  assert.match(listed, /a\.md · .*fresh/); assert.match(listed, /b\.md · .*overdue/); assert.match(listed, /c\.md · .*replaced/);
  assert.equal(run('--check', '--today', '2030-01-01', d).status, 0, 'every document overdue: the check still passes');
});

test('The real library passes the check and its index is current', () => {
  assert.deepEqual(R.check(DIR), []);
  assert.equal(read(path.join(DIR, 'INDEX.md')), R.indexText(R.list(DIR)));
  const topics = R.list(DIR).map((r) => r.file.replace(/-\d{4}-\d{2}-\d{2}\.md$/, ''));
  for (const t of ['flow-vs-prompt', 'hooks-effectiveness', 'page-design', 'page-reading-tests', 'eval-tuning']) assert.ok(topics.includes(t), 'the past research "' + t + '" is in the library');
  const readme = read(path.join(DIR, 'README.md'));
  for (const k of ['Question', 'Date', 'Review by', 'Confidence', 'Status', 'Supports', 'Updates', 'Run', 'Summary', 'Findings', 'Conclusion', 'Not verified']) assert.match(readme, new RegExp(k), k);
  assert.match(readme, /main document/); assert.match(readme, /sub-document/); assert.match(readme, /90 days/);
  assert.match(readme, /node src\/scripts\/research\.js --write/);
  assert.deepEqual(R.CHECKED, { cmd: 'node src/scripts/research.js --check', reads: ['docs/research'] });
});
