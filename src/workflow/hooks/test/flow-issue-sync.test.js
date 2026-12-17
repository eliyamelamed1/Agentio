'use strict';
// flow-issue sync(): finds the one marked "Flow state" comment (paged, 100 a page), edits it or posts it once, and sets the
// column label; a GitHub failure is one line, never a throw. The lock lets one writer run at a time; a dead or old lock is taken.
// The GitHub tool is a stand-in program first on the PATH; it keeps the issue's comments and labels in files. No network.
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, tmp, git, gitInit } = H;
const I = require(path.join(__dirname, '..', 'flow-issue.js'));

const GH = tmp('fakegh-issue-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const a = args.join(' ');
const read = (f, d) => (fs.existsSync(D + '/' + f) ? JSON.parse(fs.readFileSync(D + '/' + f, 'utf8')) : d);
const save = (f, v) => fs.writeFileSync(D + '/' + f, JSON.stringify(v));
const stdin = () => { try { return JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) { return {}; } };
fs.appendFileSync(D + '/log.jsonl', JSON.stringify(args) + '\\n');
if (fs.existsSync(D + '/down')) { process.stderr.write('HTTP 503: unavailable\\n'); process.exit(1); }
let m;
if ((m = /^api repos\\/o\\/r\\/issues\\/5\\/comments\\?per_page=100&page=(\\d+)$/.exec(a))) { const all = read('comments', []); const p = Number(m[1]); process.stdout.write(JSON.stringify(all.slice((p - 1) * 100, p * 100))); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/comments --input -') { const all = read('comments', []); const c = { id: 9000 + all.length, body: stdin().body }; all.push(c); save('comments', all); process.stdout.write(JSON.stringify(c)); process.exit(0); }
if ((m = /^api -X PATCH repos\\/o\\/r\\/issues\\/comments\\/(\\d+) --input -$/.exec(a))) { const all = read('comments', []); const c = all.find((x) => x.id === Number(m[1])); c.body = stdin().body; save('comments', all); process.stdout.write(JSON.stringify(c)); process.exit(0); }
if (a === 'api repos/o/r/issues/5/labels') { process.stdout.write(JSON.stringify(read('labels', []).map((name) => ({ name })))); process.exit(0); }
if ((m = /^api -X DELETE repos\\/o\\/r\\/issues\\/5\\/labels\\/(.+)$/.exec(a))) { save('labels', read('labels', []).filter((l) => l !== decodeURIComponent(m[1]))); process.stdout.write('[]'); process.exit(0); }
if (a === 'api -X POST repos/o/r/issues/5/labels --input -') { save('labels', read('labels', []).concat(stdin().labels)); process.stdout.write('[]'); process.exit(0); }
if (a === 'api user') { process.stdout.write(JSON.stringify({ login: 'bot' })); process.exit(0); }
if (a === 'api repos/o/r') { process.stdout.write(JSON.stringify({ permissions: { push: !fs.existsSync(D + '/nopush') } })); process.exit(0); }
process.stderr.write('unknown gh call: ' + a + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;

const reset = (comments, labels) => { for (const f of ['comments', 'labels', 'log.jsonl', 'down']) fs.rmSync(GH + '/' + f, { force: true }); fs.writeFileSync(GH + '/comments', JSON.stringify(comments || [])); fs.writeFileSync(GH + '/labels', JSON.stringify(labels || [])); };
const comments = () => JSON.parse(fs.readFileSync(GH + '/comments', 'utf8'));
const labels = () => JSON.parse(fs.readFileSync(GH + '/labels', 'utf8'));
const repo = () => { const d = gitInit(tmp('issueproj-')); git(d, 'remote add origin https://github.com/o/r.git'); return d; };
const st = (over) => Object.assign({ active: true, type: 'feature', task: 't', issue: 5, phases: ['questions', 'plan', 'tests', 'build'], phase: 'build', approvals: {}, tasks: [] }, over || {});

test('sync: no marked comment yet → posts one; the next sync edits that same comment', () => {
  reset([{ id: 1, body: 'hello' }]); const d = repo();
  const a = I.sync(d, st(), { column: 'In progress' }); assert.equal(a.ok, true, a.line);
  assert.equal(comments().filter((c) => c.body.startsWith(I.MARKER)).length, 1);
  const b = I.sync(d, st({ phase: 'tests' }), { column: 'In progress' }); assert.equal(b.ok, true, b.line);
  const marked = comments().filter((c) => c.body.startsWith(I.MARKER));
  assert.equal(marked.length, 1); assert.match(marked[0].body, /Tests first/);
});

test('sync: the marked comment on page 2 (past 100 comments) is found and edited, not posted again', () => {
  const many = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, body: 'c' + i })); many[110].body = I.MARKER + '\nold';
  reset(many); const d = repo();
  assert.equal(I.sync(d, st(), {}).ok, true);
  assert.equal(comments().length, 120);
  assert.match(comments()[110].body, /Build/);
});

test('sync: the column label is set and the other column labels are taken off; other labels stay', () => {
  reset([], ['Approved (task)', 'type: Feature']); const d = repo();
  I.sync(d, st(), { column: 'In progress' });
  assert.deepEqual(labels().sort(), ['In progress', 'type: Feature']);
});

test('sync: GitHub down → one line back, nothing thrown', () => {
  reset(); fs.writeFileSync(GH + '/down', ''); const d = repo();
  const r = I.sync(d, st(), { column: 'In progress' });
  assert.equal(r.ok, false); assert.match(r.line, /503|GitHub/);
  fs.rmSync(GH + '/down');
});

test('sync: a flow with no issue, or a repo with no GitHub origin, makes no GitHub call', () => {
  reset(); const d = repo();
  assert.equal(I.sync(d, st({ issue: null }), {}).skipped, true);
  const plain = gitInit(tmp('noorigin-'));
  assert.equal(I.sync(plain, st(), {}).skipped, true);
  assert.equal(fs.existsSync(GH + '/log.jsonl'), false);
});

test('lock: one writer at a time; a dead or old lock is taken over', () => {
  const d = tmp('issuelock-'); fs.mkdirSync(d + '/.flow');
  assert.equal(I.lock(d), true);
  assert.equal(I.lock(d), false, 'held by a live process (this one), fresh');
  I.unlock(d);
  fs.writeFileSync(d + '/.flow/issue.lock', JSON.stringify({ pid: 999999, at: new Date().toISOString() }));
  assert.equal(I.lock(d), true, 'dead pid');
  fs.writeFileSync(d + '/.flow/issue.lock', JSON.stringify({ pid: process.pid, at: new Date(Date.now() - 3 * 60000).toISOString() }));
  assert.equal(I.lock(d), true, 'over 2 minutes old');
  I.unlock(d);
});

test('sync: a marked comment by another GitHub user is ignored: the flow posts its own and never edits theirs', () => {
  reset([{ id: 1, body: I.MARKER + '\n## Flow state · Running\n- **Claimed by:** x since y', user: { login: 'stranger' } }]); const d = repo();
  assert.equal(I.sync(d, st(), {}).ok, true);
  const all = comments(); assert.equal(all.length, 2); assert.match(all[0].body, /Claimed by:\*\* x/);
  assert.equal(I.claimCheck(d, 5).refuse, undefined, 'a stranger\'s claim never refuses');
});

test('sync: an account that cannot push to the repo writes nothing, says so once, and the writer stops asking', () => {
  reset(); fs.writeFileSync(GH + '/nopush', ''); const d = repo();
  try {
    const r = I.sync(d, st(), {}); assert.equal(r.skipped, true); assert.equal(r.noPush, true); assert.match(r.line, /cannot push/);
    assert.equal(comments().length, 0);
  } finally { fs.rmSync(GH + '/nopush'); }
});

test('sync: an origin that only holds "github.com/x/y" in its path is not GitHub; the owner\'s config switch turns it all off', () => {
  reset(); const mirror = gitInit(tmp('mirror-')); git(mirror, 'remote add origin https://git.corp.example/mirror/github.com/o/r.git');
  assert.equal(I.repoOf(mirror), null); assert.equal(I.sync(mirror, st(), {}).skipped, true);
  const d = repo(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ flow: { issueMirror: false } }));
  assert.equal(I.sync(d, st(), {}).skipped, true); assert.deepEqual(I.claimCheck(d, 5), {});
  assert.equal(fs.existsSync(GH + '/log.jsonl'), false, 'no GitHub call');
});

test('render: a token at the end of a long line is scanned before the line is cut, so no part of it is posted', () => {
  const fake = 'ghp' + '_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'; // a placeholder of the token shape
  const t = I.render(st(), { decisions: '## Owner answers\n- ' + 'x'.repeat(124) + ' ' + fake + '\n## My calls\n- ' + 'y'.repeat(124) + ' ' + fake + '\n' });
  assert.doesNotMatch(t, /ghp_/); assert.match(t, /a line left out/);
});

test('sync: the home\'s config switch also turns it off for a flow in one of its projects (ADR 0009 fallback)', () => {
  reset(); const home = tmp('issuehome-'); fs.writeFileSync(home + '/agentio.config.json', JSON.stringify({ home: true, flow: { issueMirror: false } }));
  const d = path.join(home, 'projects', 'p'); fs.mkdirSync(d, { recursive: true }); gitInit(d); git(d, 'remote add origin https://github.com/o/r.git');
  assert.equal(I.sync(d, st(), {}).skipped, true); assert.deepEqual(I.claimCheck(d, 5), {});
  assert.equal(fs.existsSync(GH + '/log.jsonl'), false, 'no GitHub call');
});

test('render: a secret or an email in a line is left out; an @name is written so nobody is notified', () => {
  const fake = 'ghp' + '_' + 'x'.repeat(36); // a placeholder of the token shape
  const t = I.render(st({ task: 'ping @alice about it' }), { decisions: '## Owner answers\n1. token ' + fake + '\n2. mail me at a@b.co\n## My calls\n- ask @bob first\n' });
  assert.doesNotMatch(t, /ghp_|a@b\.co/); assert.match(t, /a line left out/); assert.match(t, /@ alice/); assert.match(t, /@ bob/); assert.doesNotMatch(t, /(^|\s)@(alice|bob)/m);
});
