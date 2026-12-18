'use strict';
// The board approval, wired (issue 122): STATE start --issue N reads the issue once. The owner's own comment "approved" opens the
// flow in Auto mode with the interview done, a receipt and the owner's answers; anything else opens it as before and says why;
// an On hold label refuses the start. The GitHub tool is a stand-in first on the PATH that serves files. No network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call: the hooks here start the detached issue writer
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, tmp, git, gitInit, cli, state } = H;
const B = require(path.join(__dirname, '..', 'flow-board-ok.js'));

const GH = tmp('fakegh-board-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const a = process.argv.slice(2).join(' ');
const read = (f, d) => (fs.existsSync(D + '/' + f) ? JSON.parse(fs.readFileSync(D + '/' + f, 'utf8')) : d);
fs.appendFileSync(D + '/log.jsonl', JSON.stringify(a) + '\\n');
if (a === 'api user') { process.stdout.write(JSON.stringify({ login: 'owner' })); process.exit(0); }
if (a === 'api repos/o/r') { process.stdout.write(JSON.stringify({ owner: { login: 'owner', type: 'User' }, permissions: { admin: true, push: true } })); process.exit(0); }
if (a === 'api repos/o/r/issues/5') { if (fs.existsSync(D + '/down')) { process.stderr.write('HTTP 503'); process.exit(1); } process.stdout.write(JSON.stringify(read('issue', {}))); process.exit(0); }
if (/^api repos\\/o\\/r\\/issues\\/5\\/comments\\?per_page=100&page=\\d+$/.test(a)) { process.stdout.write(JSON.stringify(/page=1$/.test(a) ? read('comments', []) : [])); process.exit(0); }
if (a === 'api repos/o/r/issues/5/labels') { process.stdout.write('[]'); process.exit(0); }
if (/^api repos\\/o\\/r\\/pulls\\?/.test(a)) { process.stdout.write('[]'); process.exit(0); }
process.stdout.write('{}'); process.exit(0);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;

const T = (min) => new Date(Date.parse(B.SINCE) + min * 60000).toISOString();
const comment = (body, min, app) => ({ id: 1000 + min, body, user: { login: 'owner', type: 'User' }, performed_via_github_app: app ? { slug: 'claude' } : null, created_at: T(min), updated_at: T(min), html_url: 'https://github.com/o/r/issues/5#issuecomment-' + min });
const ANSWERS = comment('## Interview answers\n\n1. **Lock after how long?** 15 minutes\n', 10, true);
const PLAN = comment('## Enriched plan (full, for any agent)\n\n**T1:** lock the account after 5 failed tries\n', 20, true);
const save = (f, v) => fs.writeFileSync(GH + '/' + f, JSON.stringify(v));
/** The issue as GitHub would show it. */
function github(comments, labels) {
  for (const f of ['log.jsonl', 'down']) fs.rmSync(GH + '/' + f, { force: true });
  save('issue', { state: 'open', title: 'Lock an account after failed tries', labels: (labels || []).map((name) => ({ name })) }); save('comments', comments);
}
const calls = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8'); } catch (e) { return ''; } };
const repo = () => { const d = gitInit(H.project()); git(d, 'remote add origin https://github.com/o/r.git'); return d; };
/** STATE start as the agent runs it: the Bash tool's hook sees the command first (it reads GitHub and keeps the answer), then the
 *  command runs. A start the hook did not see has only its own PATH, which could name any "gh": it is granted nothing. */
function start(d, ...args) {
  const pre = H.bash(d, 'node "' + H.HOOKS.replace(/\\/g, '/') + '/flow-state.js" start ' + args.map((a) => (/\s/.test(a) ? '"' + a + '"' : a)).join(' '));
  assert.equal(pre.code, 0, pre.err);
  return cli(d, 'start', ...args);
}

test('the owner\'s own "approved": the flow opens in Auto with the interview done, a receipt naming the comment, the issue\'s title and the owner\'s answers', () => {
  github([ANSWERS, PLAN, comment('approved', 30)]); const d = repo();
  const r = start(d, 'feature', 'whatever the agent typed', '--issue', '5'); assert.equal(r.code, 0, r.err);
  const s = state(d);
  assert.equal(s.mode, 'auto'); assert.equal(s.asked, true); assert.equal(s.answered, true); assert.equal(s.task, 'Lock an account after failed tries');
  for (const k of ['mode', 'answers']) { assert.equal(typeof s.receipts[k].at, 'string'); assert.match(s.receipts[k].prompt, /issuecomment-30/); }
  assert.match(r.out, /Board approval: the owner approved this task .*issuecomment-30/);
  const dec = fs.readFileSync(d + '/.flow/DECISIONS.md', 'utf8');
  assert.match(dec, /## Owner answers[\s\S]*1\. \*\*Lock after how long\?\*\* 15 minutes/); assert.match(dec, /lock the account after 5 failed tries/);
  assert.match(cli(d, 'status').out, /Mode: auto[\s\S]*board approval/i, 'the receipt shows in status');
  const n = cli(d, 'next'); assert.equal(n.code, 0, n.err); assert.equal(state(d).phase, 'plan', 'no questions page, no typed pick');
});

test('no approval of the owner\'s own: the flow opens as before, with no pick and the interview still to do, and says why', () => {
  for (const [comments, why] of [[[ANSWERS, PLAN], /no comment "approved"/], [[ANSWERS, PLAN, comment('approved', 30, true)], /no comment "approved"/], [[ANSWERS, comment('approved', 15), PLAN], /changed after the approval/]]) {
    github(comments); const d = repo();
    const r = start(d, 'feature', 'add login', '--issue', '5'); assert.equal(r.code, 0, r.err);
    const s = state(d);
    assert.equal(s.mode, undefined); assert.ok(!s.asked && !s.answered); assert.equal(s.task, 'add login'); assert.ok(!(s.receipts && s.receipts.mode));
    assert.match(r.out + r.err, why); assert.match(r.out + r.err, /Board approval: none/);
    assert.notEqual(cli(d, 'next').code, 0, 'the questions still wait');
  }
});

test('GitHub cannot be read: nothing is granted, the flow opens and asks as before', () => {
  github([ANSWERS, PLAN, comment('approved', 30)]); fs.writeFileSync(GH + '/down', ''); const d = repo();
  const r = start(d, 'feature', 'add login', '--issue', '5'); assert.equal(r.code, 0, r.err);
  assert.equal(state(d).mode, undefined); assert.match(r.out + r.err, /Board approval: none/);
});

test('On hold: the start is refused and no flow opens, approved or not', () => {
  github([ANSWERS, PLAN, comment('approved', 30)], ['Approved (task)', 'On hold']); const d = repo();
  const r = start(d, 'feature', 'add login', '--issue', '5');
  assert.notEqual(r.code, 0); assert.match(r.out + r.err, /On hold/); assert.ok(!fs.existsSync(d + '/.flow/state.json'), 'no flow was opened');
});

test('a start the hook did not see grants nothing, whatever its own GitHub tool answers; the hook\'s reading is used once', () => {
  github([ANSWERS, PLAN, comment('approved', 30)]); const d = repo();
  const r = cli(d, 'start', 'feature', 'add login', '--issue', '5'); assert.equal(r.code, 0, r.err);
  assert.equal(state(d).mode, undefined); assert.match(r.out + r.err, /Board approval: none \(the hook that guards this command kept no reading/);
  const d2 = repo(); assert.equal(start(d2, 'feature', 'add login', '--issue', '5').code, 0); assert.equal(state(d2).mode, 'auto');
  const d3 = repo(); assert.equal(cli(d3, 'start', 'feature', 'add login', '--issue', '5').code, 0); assert.equal(state(d3).mode, undefined, 'the reading d2 used is gone');
  // A reading older than a few minutes is not this start's: the hook reads, the reading is aged, the start gets nothing.
  const d4 = repo(); assert.equal(H.bash(d4, 'node "' + H.HOOKS.replace(/\\/g, '/') + '/flow-state.js" start feature x --issue 5').code, 0);
  const kept = B.keptFile('o/r', 5); const k = JSON.parse(fs.readFileSync(kept, 'utf8')); assert.equal(k.result.ok, true); k.at -= B.KEPT_MS + 1000; fs.writeFileSync(kept, JSON.stringify(k));
  assert.equal(cli(d4, 'start', 'feature', 'x', '--issue', '5').code, 0); assert.equal(state(d4).mode, undefined, 'an old reading grants nothing');
});

test('a start with no issue reads no issue and says nothing about the board', () => {
  github([ANSWERS, PLAN, comment('approved', 30)]); const d = repo();
  process.env.AGENTIO_ISSUE_OPEN = '0';
  try { const r = cli(d, 'start', 'feature', 'add login'); assert.equal(r.code, 0, r.err); assert.doesNotMatch(r.out + r.err, /Board approval/); assert.doesNotMatch(calls(), /"api repos\/o\/r\/issues\/5"/, 'the issue itself is read only for the approval (an earlier test\'s writer may still write its comment)'); assert.equal(state(d).mode, undefined); } finally { delete process.env.AGENTIO_ISSUE_OPEN; }
});
