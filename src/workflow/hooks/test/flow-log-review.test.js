'use strict';
// Round 1 review of the flow logs: the fixes of the code and security findings, each with the test that was missing.
//  - A prompt that is not the user's typing (a background-task notice, a helper's hand-back) does not end the user's wait as an unplanned
//    stop, and is not "a change asked" at the plan stop or "a remark" at the result stop.
//  - The record's project part reads at most 2000 files in about a second, skips the heavy folders, and the user's ok or stop is in the
//    state before the record's slow work starts.
//  - The report goes to the Agentio repo, or to the repo the user wrote into the report.json of the state home: never to a project's
//    agentio.config.json. Texts are posted only when they are the texts of the final page; else numbers only, said in the local record.
//  - The scrub refuses the bare name of a scoped package, and the names in the other manifests and the git remote.
// The GitHub tool is a stand-in program put first on the PATH: nothing here reaches GitHub or the network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): the final approvals here start the report sender, which must outlive its hook as an orphan
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, cp, project, cli, say, setState, gitInit, tmp, ROOT, IDLE, L } = H;
const T = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-timeline.js'));
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));
const PARTS = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats-parts.js'));
const FT = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-turn.js'));
const SEND = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report-send.js'));
const R = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report.js'));
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', n + '.json'), 'utf8'));
const NOTICES = ['<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>', '[SYSTEM NOTIFICATION] a background run is done', 'Another Claude session sent a message: the helper is done'];

// ---- the stand-in GitHub tool (the same as the other report tests') ----
const GH = tmp('fakegh-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const comment = args[0] === 'issue' && args[1] === 'comment';
let stdin = ''; if (comment || args[1] === 'create') { try { stdin = fs.readFileSync(0, 'utf8'); } catch (e) { stdin = ''; } }
fs.appendFileSync(D + '/log.jsonl', JSON.stringify({ args, stdin }) + '\\n');
const has = (f) => fs.existsSync(D + '/' + f);
if (args[0] === 'api' && args[1] === 'user') { process.stdout.write('tester\\n'); process.exit(0); }
if (args[0] === 'issue' && args[1] === 'list') { process.stdout.write(has('issue') ? '[{"number":7,"title":"Flow reports"}]' : '[]'); process.exit(0); }
if (args[0] === 'issue' && args[1] === 'create') { fs.writeFileSync(D + '/issue', ''); process.stdout.write('https://github.com/someone/kit/issues/7\\n'); process.exit(0); }
if (comment) { process.stdout.write('https://github.com/someone/kit/issues/7#issuecomment-1\\n'); process.exit(0); }
process.stderr.write('unknown gh call: ' + args.join(' ') + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;
const calls = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
const comments = () => calls().filter((c) => c.args[0] === 'issue' && c.args[1] === 'comment');
const blocks = (body) => Array.from(String(body).matchAll(/```json\n([\s\S]*?)\n```/g)).map((m) => JSON.parse(m[1]));
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function waitFor(fn, ms) { const end = Date.now() + (ms || 25000); let v = fn(); while (!v && Date.now() < end) { sleep(150); v = fn(); } return v; }
const sent = (d) => L.readJson(d + '/docs/flow-stats/reported.json', {});
const recordOf = (d) => path.posix.basename(H.state(d).statsFile);
const fresh = (cfg) => gitInit(project(cfg));

/** A flow at the result stop with the plan and the result page data, as the page test makes it. */
function atExplain(d) {
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  setState(d, { phase: 'explain' });
  fs.writeFileSync(d + '/.flow/RETRO.md', '# RETRO\n\n- The red test caught a wrong field\n');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ spec: { title: 'Lock an account after failed logins', why: 'Anyone could guess passwords without a limit.', how: 'Count failed tries and refuse the 6th', agreed: fx('plan').spec.agreed } }));
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(fx('explain')));
  return d;
}
function build(d) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env });
  assert.equal(r.status, 0, 'the page builds: ' + r.stderr);
  return fs.readFileSync(d + '/.flow/explain.html', 'utf8');
}

// ---------------------------------------------------------------- finding 1: a notice is not the user's prompt
test('A Stop, then a background notice or a helper\'s hand-back: no wait, no unplanned stop; the user\'s own prompt then ends it', () => {
  const d = project(); assert.equal(cli(d, 'start', 'feature', 'add login').code, 0); const s = L.readState(d);
  for (const n of NOTICES) {
    T.onEvent(d, s, 'Stop', {}, false); T.onEvent(d, s, 'UserPromptSubmit', { prompt: n }, false);
    assert.equal(T.read(d).filter((e) => e.k === 'wait').length, 0, 'not the user\'s wait: ' + n.slice(0, 20));
    assert.deepEqual(T.summarize(T.read(d), Date.now(), []).unplanned, [], 'no unplanned stop: ' + n.slice(0, 20));
  }
  T.onEvent(d, s, 'UserPromptSubmit', { prompt: 'looks fine, carry on' }, false);
  const waits = T.read(d).filter((e) => e.k === 'wait'); assert.equal(waits.length, 1, 'the user\'s own words end the wait');
  assert.equal(T.summarize(T.read(d), Date.now(), []).unplanned.length, 1, 'a turn that ended with nothing asked is still an unplanned stop');
});

test('A background notice at the plan stop is not a change asked; at the result stop it is not a remark (reopen); the user\'s words are', () => {
  const d = fresh(); H.atPlan(d);
  say(d, NOTICES[0] + ' the background run is done'); assert.equal(T.read(d).filter((e) => e.k === 'ask').length, 0, 'a notice is not a change asked');
  say(d, 'please also cover the logout page'); assert.equal(T.read(d).filter((e) => e.k === 'ask').length, 1, 'the user\'s words are');
  const e = fresh(); atExplain(e);
  say(e, NOTICES[2]); assert.equal(T.read(e).filter((x) => x.k === 'reopen').length, 0, 'a hand-back is not a remark at the result stop');
  say(e, 'the title on the page is wrong'); assert.equal(T.read(e).filter((x) => x.k === 'reopen').length, 1, 'the user\'s words are');
});

// ---------------------------------------------------------------- finding 2: the project scan is capped; the ok is written first
const put = (d, rel, n) => { fs.mkdirSync(d + '/' + rel, { recursive: true }); for (let i = 0; i < n; i++) fs.writeFileSync(d + '/' + rel + '/f' + i + '.js', '1'); };

test('The project scan stops at 2000 files, skips the heavy folders and the folders .gitignore names, and keeps to its time budget', () => {
  const big = tmp('scanbig-'); put(big, 'src', 2100);
  assert.equal(PARTS.projectOf(big).files, 2000, 'more than 2000 files read as 2000: "large"'); assert.deepEqual(PARTS.projectOf(big).languages, ['JavaScript']);
  const d = tmp('scanheavy-'); put(d, 'src', 3); fs.writeFileSync(d + '/.gitignore', '# build output\nout/\n/cache/\n*.log\n');
  for (const h of ['node_modules', '.git', 'Library', 'venv', '.venv', 'dist', 'build', 'target', 'out', 'cache', '.claude']) put(d, h, 40);
  put(d, 'a/b/Library', 5); // at any depth
  assert.equal(PARTS.projectOf(d).files, 4, '3 sources and the .gitignore: nothing of the heavy folders (a/b/Library included)');
  const t0 = Date.now(); assert.deepEqual(PARTS.scanFiles(big, { ms: -1 }), [], 'a spent budget reads nothing'); assert.ok(Date.now() - t0 < 500);
  const root = tmp('scanroot-'); fs.writeFileSync(root + '/project.godot', ''); put(root, 'assets', 2500);
  assert.equal(PARTS.projectOf(root).kind, 'game', 'the files nearest the root are read first, so a cap never hides the project\'s own marker');
});

test('The user\'s final ok and "flow stop" are in the state before the record\'s slow work starts', () => {
  const seen = {}; const orig = ST.write; const prev = process.env.CLAUDE_PROJECT_DIR;
  const run = (d, prompt, key) => {
    ST.write = (dir, root, s) => { const disk = H.state(dir); seen[key] = { active: disk.active, ok: disk.approvals.explain }; return orig(dir, root, s); };
    process.env.CLAUDE_PROJECT_DIR = d;
    try { FT.parts({ prompt, cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 's1', transcript_path: H.transcript(IDLE, 's1') }); } finally { ST.write = orig; if (prev === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = prev; }
  };
  const a = fresh(); atExplain(a); fs.writeFileSync(a + '/.flow/explain.html', '<html>'); run(a, 'ok', 'ok');
  assert.ok(seen.ok, 'the record was being written'); assert.deepEqual(seen.ok, { active: false, ok: true }, 'the ok was already in the state file');
  const b = fresh(); assert.equal(cli(b, 'start', 'feature', 'add logout').code, 0); run(b, 'flow stop', 'stop');
  assert.ok(seen.stop, 'the record was being written'); assert.equal(seen.stop.active, false, 'the stop was already in the state file');
});

// ---------------------------------------------------------------- finding 4: the destination
test('A project config with report.repo set still posts to the Agentio repo; only the user\'s own report.json names another', () => {
  const evil = 'someone/evil'; const d = fresh({ report: { repo: evil } });
  assert.equal(say(d, 'flow report on').code, 0); assert.equal(SEND.repoOf(d), SEND.REPO, 'the project\'s file does not choose');
  atExplain(d); fs.writeFileSync(d + '/.flow/explain.html', '<html>'); const before = comments().length; assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => sent(d)[file]), 'sent'); const posted = comments().slice(before);
  assert.equal(posted.length, 1); assert.ok(posted[0].args.includes(SEND.REPO), 'posted to the default'); assert.ok(!posted[0].args.includes(evil), 'never to the repo the project named');
  assert.ok(!calls().some((c) => c.args.includes(evil)), 'no call names it');
  assert.ok(!/report\.repo/.test(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'INSTALL.md'), 'utf8')), 'INSTALL no longer offers the project setting');
  // The user's own switch file may hold a destination; typing a switch keeps it.
  const f = L.stateHome() + '/report.json'; fs.writeFileSync(f, JSON.stringify(Object.assign(L.readJson(f, {}), { repo: 'someone/kit' })));
  assert.equal(SEND.repoOf(d), 'someone/kit'); assert.equal(say(d, 'flow report numbers').code, 0); assert.equal(SEND.repoOf(d), 'someone/kit', 'a switch keeps the user\'s destination');
  fs.writeFileSync(f, JSON.stringify(Object.assign(L.readJson(f, {}), { repo: 'not a repo; rm -rf' }))); assert.equal(SEND.repoOf(d), SEND.REPO, 'a bad value is ignored');
  say(d, 'flow report off');
});

// ---------------------------------------------------------------- finding 5: only the texts the user saw
test('Texts that changed after the page was built: numbers only, said in the local record; unchanged texts still go', () => {
  const ok = fresh(); assert.equal(say(ok, 'flow report on').code, 0); atExplain(ok);
  assert.match(build(ok), /<meta name="flow-texts" content="[0-9a-f]{64}">/, 'the page carries the hash of its panel\'s texts');
  let before = comments().length; assert.equal(say(ok, 'ok').code, 0); const f1 = recordOf(ok);
  assert.ok(waitFor(() => sent(ok)[f1]), 'sent'); assert.equal(blocks(comments().slice(before)[0].stdin).length, 2, 'the texts of the page the user read are posted');
  assert.equal(H.state(ok).report.texts.length, 64, 'the approval kept the hash of the page it approved');

  const d = fresh(); assert.equal(say(d, 'flow report on').code, 0); atExplain(d); build(d);
  fs.appendFileSync(d + '/.flow/RETRO.md', '- Plain prose the user never saw on the page\n'); // after the page was built, before the ok
  before = comments().length; assert.equal(say(d, 'ok').code, 0); const f2 = recordOf(d);
  assert.ok(waitFor(() => sent(d)[f2]), 'the numbers still go'); const posted = comments().slice(before); assert.equal(posted.length, 1);
  assert.equal(blocks(posted[0].stdin).length, 1, 'numbers only: no texts block'); assert.ok(!posted[0].stdin.includes('Plain prose') && !posted[0].stdin.includes('add login'), 'no text of the flow is posted');
  assert.equal(sent(d)[f2].mode, 'numbers');
  const last = L.readJson(L.statePath(d).replace(/\.json$/, '.report-last.json'), null); assert.ok(last && /numbers only/i.test(last.note), 'the local record says so');
  const page = waitFor(() => { const h = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); return /Sent as numbers only/.test(h) ? h : null; }); assert.ok(page, 'the rebuilt page says so');

  // Reporting switched on after the page was built with no texts on it: the user never saw texts, so none go.
  const n = fresh(); assert.equal(say(n, 'flow report numbers').code, 0); atExplain(n); assert.match(build(n), /name="flow-texts" content="none"/);
  assert.equal(say(n, 'flow report on').code, 0); before = comments().length; assert.equal(say(n, 'ok').code, 0); const f3 = recordOf(n);
  assert.ok(waitFor(() => sent(n)[f3]), 'sent'); assert.equal(blocks(comments().slice(before)[0].stdin).length, 1, 'numbers only');
  say(n, 'flow report off');
});

// ---------------------------------------------------------------- finding 6: the names the scrub knows
test('The scrub refuses the bare name and the scope of a scoped package, and the names of the other manifests and the git remote', () => {
  const d = tmp('names-'); const base = path.basename(d);
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: '@acme/widget' }));
  const n = SEND.names(d); assert.ok(n.includes('@acme/widget') && n.includes('widget') && n.includes('acme') && n.includes(base));
  assert.equal(R.scrub('widget is slow', n), "the project's name"); assert.equal(R.scrub('the acme login is slow', n), "the project's name");
  assert.equal(R.scrub('the login is slow', n), null, 'a text with none of them stays');
  const e = tmp('names2-'); fs.writeFileSync(e + '/pyproject.toml', '[project]\nname = "snakeapp"\n'); fs.writeFileSync(e + '/Cargo.toml', '[package]\nname = "crabtool"\n'); fs.writeFileSync(e + '/go.mod', 'module github.com/o/gopher\n');
  fs.mkdirSync(e + '/.git'); fs.writeFileSync(e + '/.git/config', '[remote "origin"]\n\turl = git@github.com:owner/hiddenrepo.git\n');
  const m = SEND.names(e); for (const x of ['snakeapp', 'crabtool', 'gopher', 'hiddenrepo']) { assert.ok(m.includes(x), x); assert.equal(R.scrub(x + ' is slow', m), "the project's name", x); }
  assert.ok(SEND.names(tmp('names3-')).length === 1, 'a project with no manifest has only its folder');
});
