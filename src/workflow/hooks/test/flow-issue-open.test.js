'use strict';
// Every flow has an issue (issue 108): start with no --issue opens one (the task line as its title, in the Task enrichment column)
// and keeps its number; GitHub down → the flow opens with one line and the next change tries again; never two issues for one flow.
// The GitHub tool is a stand-in first on the PATH that keeps the issue's comments, labels and assignees in files. No network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): the hooks here start the detached issue writer, which must outlive its hook
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, tmp, git, gitInit, cli, say, state, setState } = H;
const I = require(path.join(__dirname, '..', 'flow-issue.js'));

const GH = tmp('fakegh-open-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const a = process.argv.slice(2).join(' ');
const read = (f, d) => (fs.existsSync(D + '/' + f) ? JSON.parse(fs.readFileSync(D + '/' + f, 'utf8')) : d);
const save = (f, v) => fs.writeFileSync(D + '/' + f, JSON.stringify(v));
const stdin = () => { try { return JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) { return {}; } };
fs.appendFileSync(D + '/log.jsonl', JSON.stringify(a) + '\\n');
let m;
if (/^api repos\\/o\\/r\\/issues\\/5\\/comments\\?per_page=100&page=\\d+$/.test(a)) { process.stdout.write(JSON.stringify(read('comments', []))); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/comments --input -') { const all = read('comments', []); const c = { id: 700 + all.length, body: stdin().body, updated_at: new Date().toISOString() }; all.push(c); save('comments', all); process.stdout.write(JSON.stringify(c)); process.exit(0); }
if ((m = /^api -X PATCH repos\\/o\\/r\\/issues\\/comments\\/(\\d+) --input -$/.exec(a))) { const all = read('comments', []); const c = all.find((x) => x.id === Number(m[1])); c.body = stdin().body; c.updated_at = new Date().toISOString(); save('comments', all); process.stdout.write(JSON.stringify(c)); process.exit(0); }
if (a === 'api repos/o/r/issues/5/labels') { process.stdout.write(JSON.stringify(read('labels', []).map((name) => ({ name })))); process.exit(0); }
if ((m = /^api -X DELETE repos\\/o\\/r\\/issues\\/5\\/labels\\/(.+)$/.exec(a))) { save('labels', read('labels', []).filter((l) => l !== decodeURIComponent(m[1]))); process.stdout.write('[]'); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/labels --input -') { save('labels', read('labels', []).concat(stdin().labels)); process.stdout.write('[]'); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues --input -') { if (fs.existsSync(D + '/down')) { process.stderr.write('HTTP 503'); process.exit(1); } const all = read('issues', []); const i = Object.assign({ number: 5 + all.length }, stdin()); all.push(i); save('issues', all); process.stdout.write(JSON.stringify(i)); process.exit(0); }
if (a === 'api user') { process.stdout.write(JSON.stringify({ login: 'bot' })); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/assignees --input -') { save('assignees', [...new Set(read('assignees', []).concat(stdin().assignees))]); process.stdout.write('{}'); process.exit(0); }
if (a === 'api -X DELETE repos/o/r/issues/5/assignees --input -') { const out = stdin().assignees; save('assignees', read('assignees', []).filter((x) => !out.includes(x))); process.stdout.write('{}'); process.exit(0); }
if (/^api repos\\/o\\/r\\/pulls\\?/.test(a)) { process.stdout.write('[]'); process.exit(0); }
process.stdout.write('{}'); process.exit(0);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;

const reset = () => { for (const f of ['comments', 'labels', 'assignees', 'issues', 'down', 'log.jsonl']) fs.rmSync(GH + '/' + f, { force: true }); };
const read = (f) => (fs.existsSync(GH + '/' + f) ? JSON.parse(fs.readFileSync(GH + '/' + f, 'utf8')) : []);
const repo = () => { const d = gitInit(H.project()); git(d, 'remote add origin https://github.com/o/r.git'); return d; };
async function until(check) { const end = Date.now() + 15000; while (Date.now() < end) { if (check()) return true; await new Promise((r) => setTimeout(r, 100)); } return check(); }
const marked = () => read('comments').filter((c) => String(c.body).startsWith(I.MARKER));
const settle = () => new Promise((r) => setTimeout(r, 800));

test('open issue: start with no --issue opens one issue, titled with the task, in the Task enrichment column', async () => {
  reset(); const d = repo();
  const r = cli(d, 'start', 'feature', 'add login form'); assert.equal(r.code, 0, r.err);
  const all = read('issues'); assert.equal(all.length, 1);
  assert.equal(all[0].title, 'add login form'); assert.deepEqual(all[0].labels, ['Task enrichment (interview + plan)']);
  assert.equal(state(d).issue, all[0].number); assert.match(r.out + r.err, new RegExp('#' + all[0].number));
  assert.ok(await until(() => marked().length === 1));
});

test('open issue: later steps never open a second one', async () => {
  reset(); const d = repo(); cli(d, 'start', 'feature', 'add login form');
  setState(d, { phase: 'tests', approvals: { plan: true, explain: false }, tasks: [{ id: 'T1', title: 'x', files: [], tests: [] }], current: null });
  assert.equal(cli(d, 'task', 'T1').code, 0); await settle();
  assert.equal(read('issues').length, 1);
});

test('open issue: GitHub down → the flow opens with one line; the next change opens it, once', async () => {
  reset(); fs.writeFileSync(GH + '/down', ''); const d = repo();
  const r = cli(d, 'start', 'feature', 'add login form'); assert.equal(r.code, 0, r.err);
  assert.match(r.err, /issue/i); assert.ok(!state(d).issue); assert.equal(read('issues').length, 0);
  fs.rmSync(GH + '/down');
  setState(d, { phase: 'tests', approvals: { plan: true, explain: false }, tasks: [{ id: 'T1', title: 'x', files: [], tests: [] }, { id: 'T2', title: 'y', files: [], tests: [] }], current: null });
  assert.equal(cli(d, 'task', 'T1').code, 0); assert.equal(cli(d, 'task', 'T2').code, 0); await settle();
  assert.equal(read('issues').length, 1); assert.equal(state(d).issue, read('issues')[0].number);
});

test('open issue: a project with no GitHub origin opens none, silently, and never tries again', () => {
  reset(); const d = gitInit(H.project());
  const r = cli(d, 'start', 'feature', 'add login form'); assert.equal(r.code, 0, r.err);
  assert.equal(r.err, ''); assert.equal(read('issues').length, 0); assert.ok(!state(d).issueWanted);
  setState(d, { phase: 'tests', approvals: { plan: true, explain: false }, tasks: [{ id: 'T1', title: 'x', files: [], tests: [] }], current: null });
  assert.equal(cli(d, 'task', 'T1').err, ''); assert.equal(read('issues').length, 0);
});

test('open issue: AGENTIO_ISSUE_OPEN=0 opens none', () => {
  reset(); const d = repo(); process.env.AGENTIO_ISSUE_OPEN = '0';
  try { assert.equal(cli(d, 'start', 'feature', 'add login form').code, 0); } finally { delete process.env.AGENTIO_ISSUE_OPEN; }
  assert.equal(read('issues').length, 0);
});
