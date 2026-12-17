'use strict';
// The claim (issue 108): when building starts the flow writes "Claimed by <session>" and assigns the issue; another session's claim
// changed less than 3 hours ago refuses start --issue and the start of building; an older one is taken; finish or stop releases it.
// The GitHub tool is a stand-in first on the PATH that keeps the issue's comments, labels and assignees in files. No network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): the hooks here start the detached issue writer, which must outlive its hook
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, tmp, git, gitInit, cli, say, state, setState } = H;
const I = require(path.join(__dirname, '..', 'flow-issue.js'));

const GH = tmp('fakegh-claim-');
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
if (a === 'api user') { process.stdout.write(JSON.stringify({ login: 'bot' })); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/assignees --input -') { save('assignees', [...new Set(read('assignees', []).concat(stdin().assignees))]); process.stdout.write('{}'); process.exit(0); }
if (a === 'api -X DELETE repos/o/r/issues/5/assignees --input -') { const out = stdin().assignees; save('assignees', read('assignees', []).filter((x) => !out.includes(x))); process.stdout.write('{}'); process.exit(0); }
if (/^api repos\\/o\\/r\\/pulls\\?/.test(a)) { process.stdout.write('[]'); process.exit(0); }
process.stdout.write('{}'); process.exit(0);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;

process.env.CLAUDE_CODE_SESSION_ID = 'sess-me';
const HOUR = 3600e3;
const reset = () => { for (const f of ['comments', 'labels', 'assignees', 'log.jsonl']) fs.rmSync(GH + '/' + f, { force: true }); };
const read = (f) => (fs.existsSync(GH + '/' + f) ? JSON.parse(fs.readFileSync(GH + '/' + f, 'utf8')) : []);
const repo = () => { const d = gitInit(H.project()); git(d, 'remote add origin https://github.com/o/r.git'); return d; };
async function until(check) { const end = Date.now() + 15000; while (Date.now() < end) { if (check()) return true; await new Promise((r) => setTimeout(r, 100)); } return check(); }
const marked = () => read('comments').filter((c) => String(c.body).startsWith(I.MARKER));
/** Another session's claim, its comment last changed `ago` ms before now. */
const claimedBy = (who, ago) => fs.writeFileSync(GH + '/comments', JSON.stringify([{ id: 900, body: I.MARKER + '\n## Flow state · Running\n\n- **Claimed by:** ' + who + ' since 2026-12-17 10:00 UTC\n', updated_at: new Date(Date.now() - ago).toISOString() }]));
/** A STATE command, then a wait for the background write it started: no write of one test can land in the next. */
async function quiet(d, ...args) {
  const t0 = Date.now(); const r = cli(d, ...args); if (r.code !== 0) return r;
  const res = path.join(d, '.flow', 'issue.json');
  await until(() => { try { return Date.parse(JSON.parse(fs.readFileSync(res, 'utf8')).at) >= t0 && !fs.existsSync(path.join(d, '.flow', 'issue.lock')); } catch (e) { return false; } });
  return r;
}
/** A flow at the start of building, task T1, with issue 5. */
function building(d, run) {
  setState(d, { issue: 5, phase: 'tests', approvals: { plan: true, explain: false }, tasks: [{ id: 'T1', title: 'Login form', files: [], tests: [] }], current: null });
  return (run || cli)(d, 'task', 'T1');
}

test('claim: another session\'s claim 1 hour old refuses start --issue, saying who holds it', async () => {
  reset(); claimedBy('sess-other', HOUR); const d = repo();
  const r = await quiet(d, 'start', 'feature', 'add login', '--issue', '5');
  assert.notEqual(r.code, 0); assert.match(r.err, /sess-other/); assert.match(r.err, /#5/);
  let s = null; try { s = state(d); } catch (e) { /* no state file: no flow opened */ }
  assert.ok(!s || !s.active, 'no flow opened');
});

test('claim: a claim with no change for 4 hours is free: start opens the flow', async () => {
  reset(); claimedBy('sess-other', 4 * HOUR); const d = repo();
  assert.equal((await quiet(d, 'start', 'feature', 'add login', '--issue', '5')).code, 0);
});

test('claim: the start of building refuses while another session\'s fresh claim holds', async () => {
  reset(); const d = repo(); assert.equal((await quiet(d, 'start', 'feature', 'add login', '--issue', '5')).code, 0);
  claimedBy('sess-other', HOUR);
  const r = await building(d, quiet); assert.notEqual(r.code, 0); assert.match(r.err, /sess-other/);
  assert.ok(!state(d).claim, 'not claimed');
});

test('claim: building starts → "Claimed by" this session and the issue assigned; stop releases both', async () => {
  reset(); const d = repo(); assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '5').code, 0);
  assert.ok(!state(d).claim, 'the interview does not claim');
  assert.equal(building(d).code, 0);
  assert.equal(state(d).claim.session, 'sess-me');
  assert.ok(await until(() => marked().length === 1 && /Claimed by:\*\* sess-me/.test(marked()[0].body) && read('assignees').includes('bot')), JSON.stringify([marked(), read('assignees')]));
  say(d, '/flow stop');
  assert.ok(await until(() => marked().length === 1 && !/Claimed by/.test(marked()[0].body) && /Stopped/.test(marked()[0].body) && !read('assignees').includes('bot')), JSON.stringify([marked(), read('assignees')]));
});

test('claim: GitHub down at the check → the flow goes on with one line', async () => {
  reset(); fs.writeFileSync(GH + '/comments', '{not json'); const d = repo();
  const r = await quiet(d, 'start', 'feature', 'add login', '--issue', '5');
  assert.equal(r.code, 0); assert.match(r.err, /claim/i);
});

test('claim: the same session\'s own claim never refuses', async () => {
  reset(); claimedBy('sess-me', HOUR); const d = repo();
  assert.equal((await quiet(d, 'start', 'feature', 'add login', '--issue', '5')).code, 0);
});
