'use strict';
// T1: the flow's own records fit the repo they land in, and a full test run comes after the last of them.
//  - A decisions folder that numbers its records (NNNN-slug.md, the kit's own) gets the next number, "# NNNN <title>" and its index;
//    a folder with dated records (or none) keeps the dated name.
//  - The decision record and the stats record are written in retro; leaving retro needs a green verify of the tree WITH them, so a
//    record that breaks a test is caught before the user sees the result.
//  - In the kit's own repo the engine rebuilds docs/guide.html with the records (the page lists every decision).
//  - The close message does not call the records and the guide page "files changed".
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, cli, at, state, setState, homeRepo, hsay } = require('./helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const D = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-decisions.js'));
const HM = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-home.js'));
const DRAFT = { title: 'Lock accounts in the database', decisions: ['Count failed logins per account'], why: 'A memory counter resets on deploy.', rejected: ['An in-memory counter'] };
const SLUG = 'lock-accounts-in-the-database';
const today = () => new Date().toISOString().slice(0, 10);
const rec = (title, date) => title + '\n\n- **Decision:** a.\n- **Why:** b.\n- **Rejected:** c.\n- **Date:** ' + date + '\n';
const read = (f) => fs.readFileSync(f, 'utf8');

/** A project at retro with RETRO.md, its tests green, no pace record needed; files: { rel: text } written before the flow opens. */
function atRetro(files) {
  const d = project();
  for (const [rel, text] of Object.entries(Object.assign({ green: '' }, files || {}))) { fs.mkdirSync(path.dirname(d + '/' + rel), { recursive: true }); fs.writeFileSync(d + '/' + rel, text); }
  at(d, 'retro', { tasks: [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'], redSeen: true, locked: false }], pace: { none: 'not under test here' } });
  fs.writeFileSync(d + '/.flow/RETRO.md', '- a lesson\n'); fs.writeFileSync(d + '/.flow/decision.json', JSON.stringify(DRAFT));
  return d;
}

test('a decisions folder with numbered records gets the next number, the title "# NNNN <title>" and a current index', () => {
  const d = atRetro({ 'docs/decisions/0001-first.md': rec('# 0001 First', '2026-01-01'), 'docs/decisions/0002-second.md': rec('# 0002 Second', '2026-01-02') });
  const dir = d + '/docs/decisions'; fs.writeFileSync(dir + '/INDEX.md', D.indexText(D.list(dir), D.KIT_BY));
  const r = cli(d, 'decision'); assert.equal(r.code, 0, r.err);
  const rel = 'docs/decisions/0003-' + SLUG + '.md';
  assert.match(r.out, new RegExp('^Decision kept: ' + rel.replace(/\./g, '\\.') + ' ', 'm'));
  assert.match(read(d + '/' + rel), /^# 0003 Lock accounts in the database$/m);
  assert.deepEqual(D.list(dir).map((x) => x.id), ['0001', '0002', '0003']);
  assert.equal(read(dir + '/INDEX.md'), D.indexText(D.list(dir), D.KIT_BY), 'the index keeps its generator line and lists 0003');
  assert.match(read(dir + '/INDEX.md'), /^\| 0003 \| \[Lock accounts in the database\]\(0003-lock-accounts-in-the-database\.md\) \|/m);
  assert.deepEqual(D.check(dir), []);
  assert.deepEqual(state(d).decision, { file: rel });
});

test('a folder with dated records (or none) keeps the dated name of today', () => {
  const d = atRetro({ 'docs/decisions/2026-01-01-x.md': rec('# X', '2026-01-01') });
  assert.equal(cli(d, 'decision').code, 0);
  const rel = 'docs/decisions/' + today() + '-' + SLUG + '.md';
  assert.match(read(d + '/' + rel), /^# Lock accounts in the database$/m);
  assert.equal(read(d + '/docs/decisions/INDEX.md'), D.indexText(D.list(d + '/docs/decisions'), D.PROJECT_BY));
  const e = atRetro(); assert.equal(cli(e, 'decision').code, 0); assert.ok(fs.existsSync(e + '/' + rel), 'an empty project: dated');
});

test('the retro is kept in the project beside the decisions, with its index; .flow/RETRO.md alone would be lost', () => {
  const d = atRetro(); fs.writeFileSync(d + '/.flow/RETRO.md', '# Retro\n\n- A rule a future agent follows.\n- Issue: Make X faster\n');
  const r = cli(d, 'decision'); assert.equal(r.code, 0, r.err);
  const rel = 'docs/retro/' + today() + '-' + state(d).task.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.md';
  assert.match(r.out, new RegExp('Retro kept: ' + rel.replace(/\./g, '\\.')));
  const text = read(d + '/' + rel); assert.match(text, /^- A rule a future agent follows\.$/m); assert.match(text, /\*\*Decision:\*\* \[\d{4}-\d{2}-\d{2}-lock-accounts/);
  assert.doesNotMatch(text, /^# Retro$/m, 'the RETRO.md heading gives way to the flow\'s task');
  assert.match(read(d + '/docs/retro/INDEX.md'), /\| 1 \|$/m, 'the index counts the Issue line not opened yet');
  const e = atRetro(); assert.equal(cli(e, 'decision', '--none', 'nothing decided').code, 0);
  assert.match(read(e + '/' + rel), /\*\*Decision:\*\* none \(nothing decided\)/, 'a flow with no decision keeps its retro too');
});

test('a flow start names the one lessons file, and a lessons file left in the home folder once so it gets merged', () => {
  const d = project(); fs.mkdirSync(d + '/.claude/skills/flow', { recursive: true }); fs.writeFileSync(d + '/.claude/skills/flow/LESSONS.md', '- a lesson\n');
  let r = cli(d, 'start', 'feature', 'x'); assert.match(r.out, /^Lessons: \.claude\/skills\/flow\/LESSONS\.md\. Read it/m); assert.doesNotMatch(r.out, /home folder/);
  const home = require('os').homedir() + '/.claude/skills/flow'; fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(home + '/LESSONS.md', '- written where no flow read it\n');
  try { const e = project(); r = cli(e, 'start', 'feature', 'y'); assert.match(r.out, /Lessons also found in the home folder .*merge its lines into \.claude\/skills\/flow\/LESSONS\.md/); }
  finally { fs.rmSync(home + '/LESSONS.md', { force: true }); }
});

test('the records are written in retro; leaving retro needs a green full run after them, so a record that breaks a test is caught', () => {
  const d = atRetro(); assert.equal(cli(d, 'verify').code, 0, 'green before the records');
  const r = cli(d, 'decision'); assert.equal(r.code, 0, r.err);
  const sf = state(d).statsFile; assert.ok(sf && fs.existsSync(d + '/' + sf), 'the stats record is written with the decision record: ' + sf);
  let n = cli(d, 'next'); assert.equal(n.code, 1, 'a record written after the last green verify'); assert.match(n.err, /Cannot leave "retro": .*verify/);
  fs.rmSync(d + '/green'); assert.equal(cli(d, 'verify').code, 1, 'a record that breaks a test');
  n = cli(d, 'next'); assert.equal(n.code, 1); assert.equal(state(d).phase, 'retro');
  fs.writeFileSync(d + '/green', ''); assert.equal(cli(d, 'verify').code, 0);
  const before = read(d + '/' + sf);
  n = cli(d, 'next'); assert.equal(n.code, 0, n.err); assert.equal(state(d).phase, 'explain');
  assert.equal(read(d + '/' + sf), before, 'entering explain writes nothing in the repo: the green run is still the last one');
});

test('in the kit\'s own repo the engine rebuilds the guide page with the records; a project\'s own scripts/guide.js is never run', () => {
  const GUIDE = "const fs = require('fs'); const p = require('path'); const r = p.join(__dirname, '..', '..'); const ls = (x) => { try { return fs.readdirSync(p.join(r, x)).join(','); } catch (e) { return ''; } };\n"
    + "fs.mkdirSync(p.join(r, 'docs'), { recursive: true }); fs.writeFileSync(p.join(r, 'docs', 'guide.html'), ls('docs/decisions') + ' | ' + ls('docs/flow-stats') + '\\n');\n";
  const d = atRetro({ 'src/evals/gate.js': 'process.exit(0);\n', 'src/scripts/guide.js': GUIDE });
  const r = cli(d, 'decision'); assert.equal(r.code, 0, r.err);
  const page = read(d + '/docs/guide.html'); assert.match(page, new RegExp(today() + '-' + SLUG + '\\.md'), page); assert.match(page, /\| \S+\.json/, 'built after the stats record too');
  assert.match(r.out, /docs\/guide\.html/);
  const e = atRetro({ 'src/scripts/guide.js': GUIDE }); assert.equal(cli(e, 'decision').code, 0);
  assert.equal(fs.existsSync(e + '/docs/guide.html'), false, 'not the kit (no evals/gate.js): its script is not run');
});

test('the close message does not say "files changed" when only the records and the guide page changed since the last green verify', () => {
  for (const git of [false, true]) {
    const w = homeRepo(); fs.writeFileSync(w.home + '/install.js', '// the kit installer\n'); fs.mkdirSync(w.home + '/docs', { recursive: true }); fs.writeFileSync(w.home + '/docs/guide.html', 'old\n');
    if (git) { cp.spawnSync('git', ['init', '-q'], { cwd: w.home }); cp.spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A'], { cwd: w.home }); cp.spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'first'], { cwd: w.home }); }
    at(w.home, 'explain'); setState(w.home, { verified: true, verifiedOutside: HM.outsideHash(w.home) });
    for (const [rel, text] of [['docs/decisions/0001-x.md', rec('# 0001 X', today())], ['docs/decisions/INDEX.md', 'index\n'], ['docs/flow-stats/' + today() + '-x.json', '{}\n'], ['docs/guide.html', 'rebuilt\n'], ['docs/flow-runs/' + today() + '-x/result.html', '<html>\n']]) {
      fs.mkdirSync(path.dirname(w.home + '/' + rel), { recursive: true }); fs.writeFileSync(w.home + '/' + rel, text);
    }
    const out = hsay(w.home, w.home, 'ok').out;
    assert.equal(state(w.home).active, false, out); assert.doesNotMatch(out, /Files changed since the last green check/, (git ? 'git: ' : 'no git: ') + out);
    assert.match(out, /\[flow\] Ship refreshes \.claude\/ itself/);
    fs.writeFileSync(w.home + '/src.js', 'a real change\n'); assert.notEqual(HM.outsideHash(w.home), state(w.home).verifiedOutside, 'any other file still counts');
  }
});

test('this repo: the decisions index is current, holds 0022, and every record is numbered; the guide page shows the stats folder, not its files', () => {
  const dir = path.join(ROOT, 'docs', 'decisions'); const recs = D.list(dir);
  assert.deepEqual(D.check(dir), []);
  assert.ok(recs.some((x) => x.id === '0022'), recs.map((x) => x.id).join());
  assert.deepEqual(recs.filter((x) => !/^\d{4}$/.test(x.id)).map((x) => x.file), [], 'the kit numbers its records');
  const page = read(path.join(ROOT, 'docs', 'guide.html'));
  assert.doesNotMatch(page, /flow-stats\/\d{4}-\d{2}-\d{2}/, 'the close rewrites the stats record after the last run: no test may read it');
});
