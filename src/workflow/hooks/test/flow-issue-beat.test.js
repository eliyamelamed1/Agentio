'use strict';
// The heartbeat and the restart (issue 108): any hook event while a flow runs writes the Flow state again once the last write is over
// an hour old, so a long quiet build keeps its claim. A new flow started with --issue on an issue that has a Flow state comment keeps
// the old text in .flow/RESUME.md for the new agent and resets the same comment to the new flow.
// The GitHub tool is a stand-in first on the PATH that keeps the issue's comments, labels and assignees in files. No network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): the hooks here start the detached issue writer, which must outlive its hook
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, tmp, git, gitInit, cli, say, state, setState } = H;
const I = require(path.join(__dirname, '..', 'flow-issue.js'));

const GH = tmp('fakegh-beat-');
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

const T = require(path.join(__dirname, '..', 'flow-timeline.js'));
const MIN = 60000;
const reset = () => { for (const f of ['comments', 'labels', 'assignees', 'log.jsonl']) fs.rmSync(GH + '/' + f, { force: true }); };
const read = (f) => (fs.existsSync(GH + '/' + f) ? JSON.parse(fs.readFileSync(GH + '/' + f, 'utf8')) : []);
const calls = () => (fs.existsSync(GH + '/log.jsonl') ? fs.readFileSync(GH + '/log.jsonl', 'utf8').trim().split('\n').filter(Boolean).length : 0);
const repo = () => { const d = gitInit(H.project()); git(d, 'remote add origin https://github.com/o/r.git'); return d; };
async function until(check) { const end = Date.now() + 15000; while (Date.now() < end) { if (check()) return true; await new Promise((r) => setTimeout(r, 100)); } return check(); }
const marked = () => read('comments').filter((c) => String(c.body).startsWith(I.MARKER));
/** The last write's record, dated `ago` ms before now. */
const lastWrite = (d, ago) => { fs.writeFileSync(path.join(d, '.flow', 'issue.json'), JSON.stringify({ at: new Date(Date.now() - ago).toISOString(), ok: true, line: null, id: 700 })); fs.rmSync(path.join(d, '.flow', 'issue.beat'), { force: true }); };
/** The flow's writer has finished: its result is written and its lock is gone. A slow machine (Windows CI) still runs the label
 *  and assignee calls after the comment shows, so waiting for the comment alone lets those calls land in the next count or test. */
const settled = (d) => until(() => fs.existsSync(path.join(d, '.flow', 'issue.json')) && !fs.existsSync(path.join(d, '.flow', 'issue.lock')) && !fs.existsSync(path.join(d, '.flow', 'issue.pending')));
async function started() { reset(); const d = repo(); assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '5').code, 0); assert.ok(await until(() => marked().length === 1)); assert.ok(await settled(d), 'the start\'s write ended'); return d; }

test('heartbeat: a hook event with the last write 61 minutes old writes the comment again', async () => {
  const d = await started(); lastWrite(d, 61 * MIN); const before = calls();
  T.onEvent(d, state(d), 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.ok(await until(() => calls() > before && fs.existsSync(path.join(d, '.flow', 'issue.json')) && Date.now() - Date.parse(JSON.parse(fs.readFileSync(path.join(d, '.flow', 'issue.json'), 'utf8')).at) < MIN), 'written again');
  assert.ok(await settled(d), 'the beat\'s write ended');
  assert.equal(marked().length, 1);
});

test('heartbeat: at 30 minutes nothing is written', async () => {
  const d = await started(); lastWrite(d, 30 * MIN); const before = calls();
  T.onEvent(d, state(d), 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(calls(), before);
});

test('heartbeat: many events in one hour start one write, not one each', async () => {
  const d = await started(); lastWrite(d, 61 * MIN);
  for (let i = 0; i < 5; i++) T.onEvent(d, state(d), 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.ok(fs.existsSync(path.join(d, '.flow', 'issue.beat')), 'the beat is noted at once');
  const at = fs.statSync(path.join(d, '.flow', 'issue.beat')).mtimeMs; await new Promise((r) => setTimeout(r, 50));
  T.onEvent(d, state(d), 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } });
  assert.equal(fs.statSync(path.join(d, '.flow', 'issue.beat')).mtimeMs, at, 'no second beat inside the hour');
  // the one write it started ends before the next test resets the stand-in's files
  await until(() => { try { return Date.now() - Date.parse(JSON.parse(fs.readFileSync(path.join(d, '.flow', 'issue.json'), 'utf8')).at) < MIN; } catch (e) { return false; } });
  assert.ok(await settled(d), 'the beat\'s write ended');
});

test('restart: start --issue on an issue with an old Flow state keeps its text in RESUME.md and resets the same comment', async () => {
  reset(); const old = I.MARKER + '\n## Flow state · Stopped 2026-12-17\n\n- **Step:** Build (4 of 9)\n### Tasks\n- [x] T1 Comment text\n- [ ] T2 Sync (current)\n';
  fs.writeFileSync(GH + '/comments', JSON.stringify([{ id: 777, body: old, updated_at: new Date(Date.now() - 5 * 3600e3).toISOString() }]));
  const d = repo(); assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '5').code, 0);
  const resume = fs.readFileSync(path.join(d, '.flow', 'RESUME.md'), 'utf8');
  assert.match(resume, /T2 Sync \(current\)/); assert.match(resume, /Build \(4 of 9\)/);
  assert.ok(await until(() => marked().length === 1 && marked()[0].id === 777 && /Interview/.test(marked()[0].body) && !/T2 Sync/.test(marked()[0].body)), JSON.stringify(marked()));
  assert.ok(await settled(d), 'the start\'s write ended');
});

test('restart: an issue with no Flow state comment leaves no RESUME.md', async () => {
  reset(); const d = repo(); assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '5').code, 0);
  assert.ok(!fs.existsSync(path.join(d, '.flow', 'RESUME.md')));
  assert.ok(await settled(d), 'the start\'s write ended');
});
