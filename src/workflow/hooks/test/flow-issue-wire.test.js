'use strict';
// The flow writes its issue by itself (issue 108): STATE start --issue N keeps the number; start, next and task, and the user's
// answers (with "Mode: auto"), approvals and stop each ask the detached writer for the Flow state comment and the column label.
// The GitHub tool is a stand-in first on the PATH that keeps the issue's comments and labels in files. No network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): the hooks here start the detached issue writer, which must outlive its hook
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, tmp, git, gitInit, cli, say, state, setState } = H;
const I = require(path.join(__dirname, '..', 'flow-issue.js'));

const GH = tmp('fakegh-wire-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const a = process.argv.slice(2).join(' ');
const read = (f, d) => (fs.existsSync(D + '/' + f) ? JSON.parse(fs.readFileSync(D + '/' + f, 'utf8')) : d);
// Written whole or not at all: the test reads these files while a detached writer is still running.
const save = (f, v) => { const t = D + '/' + f + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, D + '/' + f); };
const stdin = () => { try { return JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) { return {}; } };
fs.appendFileSync(D + '/log.jsonl', JSON.stringify(a) + '\\n');
let m;
if (/^api repos\\/o\\/r\\/issues\\/5\\/comments\\?per_page=100&page=\\d+$/.test(a)) { process.stdout.write(JSON.stringify(read('comments', []))); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/comments --input -') { const all = read('comments', []); const c = { id: 700 + all.length, body: stdin().body }; all.push(c); save('comments', all); process.stdout.write(JSON.stringify(c)); process.exit(0); }
if ((m = /^api -X PATCH repos\\/o\\/r\\/issues\\/comments\\/(\\d+) --input -$/.exec(a))) { const all = read('comments', []); const c = all.find((x) => x.id === Number(m[1])); c.body = stdin().body; save('comments', all); process.stdout.write(JSON.stringify(c)); process.exit(0); }
if (a === 'api repos/o/r/issues/5/labels') { process.stdout.write(JSON.stringify(read('labels', []).map((name) => ({ name })))); process.exit(0); }
if ((m = /^api -X DELETE repos\\/o\\/r\\/issues\\/5\\/labels\\/(.+)$/.exec(a))) { save('labels', read('labels', []).filter((l) => l !== decodeURIComponent(m[1]))); process.stdout.write('[]'); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/labels --input -') { save('labels', read('labels', []).concat(stdin().labels)); process.stdout.write('[]'); process.exit(0); }
if (/^api repos\\/o\\/r\\/pulls\\?/.test(a)) { process.stdout.write('[]'); process.exit(0); }
process.stdout.write('{}'); process.exit(0);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;

const reset = () => { for (const f of ['comments', 'labels', 'log.jsonl']) fs.rmSync(GH + '/' + f, { force: true }); };
// A file caught mid-write or mid-rename reads as nothing yet: every caller polls (until) or reads after the writer ended.
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(GH + '/' + f, 'utf8')); } catch (e) { return []; } };
const comments = () => readJson('comments');
const labels = () => readJson('labels');
const repo = () => { const d = gitInit(H.project()); git(d, 'remote add origin https://github.com/o/r.git'); return d; };
/** Waits for the detached writer: until check() holds, at most 15 s. */
async function until(check) { const end = Date.now() + 15000; while (Date.now() < end) { if (check()) return true; await new Promise((r) => setTimeout(r, 100)); } return check(); }
const marked = () => comments().filter((c) => String(c.body).startsWith(I.MARKER));

test('wiring: start --issue 5 keeps the number and writes the comment and the first column', async () => {
  reset(); const d = repo();
  const r = cli(d, 'start', 'feature', 'add login', '--issue', '5'); assert.equal(r.code, 0, r.err);
  assert.equal(state(d).issue, 5);
  assert.ok(await until(() => marked().length === 1 && labels().includes('Task enrichment (interview + plan)')), JSON.stringify([comments(), labels()]));
  assert.match(marked()[0].body, /Interview/);
});

test('wiring: the user\'s answers keep "Mode: auto" and their time, and the comment shows them', async () => {
  reset(); const d = repo();
  cli(d, 'start', 'feature', 'add login', '--issue', '5'); await until(() => marked().length === 1);
  setState(d, { asked: true, answered: false });
  // A built questions page with no mode text of the agent's, so the mode in the answer is the user's (flow-mode.js agentWrote).
  fs.writeFileSync(d + '/.flow/questions.html', '<p>Lock</p>\n<script>\nvar QS=[{"label":"Lock"}];\n</script>\n');
  say(d, 'Read-back: right · Lock: 15 minutes · Mode: auto');
  const s = state(d); assert.equal(s.answered, true); assert.equal(s.mode, 'auto'); assert.ok(s.receipts && s.receipts.answers && s.receipts.answers.at);
  assert.ok(await until(() => marked().length === 1 && /Mode:\*\* Auto/.test(marked()[0].body)), marked()[0] && marked()[0].body);
  assert.equal(marked().length, 1, 'edited in place, not posted again');
});

test('wiring: a step change edits the same comment', async () => {
  reset(); const d = repo();
  cli(d, 'start', 'feature', 'add login', '--issue', '5'); await until(() => marked().length === 1);
  setState(d, { phase: 'plan' }); cli(d, 'task', 'none-such');
  setState(d, { phase: 'tests', approvals: { plan: true, explain: false }, tasks: [{ id: 'T1', title: 'x', files: ['a.js'], tests: ['a.test.js'] }] });
  assert.equal(cli(d, 'task', 'T1').code, 0);
  assert.ok(await until(() => marked().length === 1 && /Tests first/.test(marked()[0].body) && labels().includes('In progress')), JSON.stringify([marked(), labels()]));
});

test('wiring: a flow with no issue writes nothing to GitHub', async () => {
  reset(); const d = repo();
  process.env.AGENTIO_ISSUE_OPEN = '0'; // the "open an issue" step (a later task) is off here
  try { assert.equal(cli(d, 'start', 'feature', 'add login').code, 0); } finally { delete process.env.AGENTIO_ISSUE_OPEN; }
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(marked().length, 0);
});

test('wiring: --issue takes "#5" or "5"; anything else is refused before anything opens', () => {
  reset(); const d = repo();
  assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '#5').code, 0); assert.equal(state(d).issue, 5);
  for (const bad of ['5a', '0', '-3', '']) {
    const e = repo(); const r = cli(e, 'start', 'feature', 'add login', '--issue', bad);
    assert.equal(r.code, 1, bad); assert.match(r.err, /--issue takes the issue number/, bad);
  }
});

test('wiring: the pull request STATE ship opened shows in the Flow state', () => {
  reset(); const d = repo(); process.env.AGENTIO_ISSUE_MIRROR = '0'; // only the text is checked here
  try { cli(d, 'start', 'feature', 'add login', '--issue', '5'); } finally { delete process.env.AGENTIO_ISSUE_MIRROR; }
  const branch = require('child_process').execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: d, encoding: 'utf8' }).trim();
  const ship = require('../flow-lib').statePath(d).replace(/\.json$/, '.ship.json');
  fs.writeFileSync(ship, JSON.stringify({ [branch]: { pr: 12, url: 'https://github.com/o/r/pull/12' } }));
  const info = I.infoOf(d, state(d)); assert.equal(info.pr, 'https://github.com/o/r/pull/12');
  assert.match(I.render(state(d), info), /Pull request:\*\* https:\/\/github\.com\/o\/r\/pull\/12/);
});
