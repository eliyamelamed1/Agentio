'use strict';
// Review round 1 of the three-stops flow, hook fixes: the commit a flow opened on is recorded; a replan never raises KIT CHANGED for a
// file the approved plan named; no reply-format check runs at Stop (it was removed); the
// replan line needs an approved plan; the install line at close compares the content outside .claude/, not the diff against HEAD;
// a read-back left NOT ANSWERED is not an answer.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, cli, hook, state, setState, at, say, homeRepo, hsay, L } = require('./helper');
const HM = require('../flow-home');
const SRC = path.resolve(__dirname, '..');

const git = (dir, ...a) => { const r = cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, 'git ' + a.join(' ') + ': ' + r.stderr); return r.stdout.trim(); };
const commitAll = (dir, msg) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '--allow-empty', '-m', msg); };

// ---- 1. the commit the flow opened on (scripts/install/waiting.js compares the live copy with it) ----
test('start records the commit HEAD is on as openedAt; a folder without git records none', () => {
  const d = project(); git(d, 'init', '-q'); commitAll(d, 'first');
  const head = git(d, 'rev-parse', 'HEAD');
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  assert.equal(state(d).openedAt, head);
  const e = project(); assert.equal(cli(e, 'start', 'feature', 'add login').code, 0);
  assert.equal(state(e).openedAt, undefined, 'no git: nothing recorded, the install check compares with HEAD as before');
});

// ---- 2. the tamper check during a replan ----
function installedHome() {
  const h = homeRepo().home;
  fs.mkdirSync(h + '/.claude/hooks', { recursive: true }); fs.mkdirSync(h + '/.claude/skills/flow', { recursive: true });
  for (const f of fs.readdirSync(SRC)) if (f.endsWith('.js')) fs.copyFileSync(SRC + '/' + f, h + '/.claude/hooks/' + f);
  for (const f of L.PAGE_FILES) { fs.mkdirSync(path.dirname(h + '/.claude/skills/flow/' + f), { recursive: true }); fs.copyFileSync(SRC + '/../skills/flow/' + f, h + '/.claude/skills/flow/' + f); } // parts/ and parts/fonts/ too
  for (const f of ['src/guards/inplan.js', 'src/guards/other.js', 'src/team/lib.js']) { fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '// ' + f + '\n'); }
  return h;
}
const RUN = "const K = require(process.argv[1]); const L = require(process.argv[2]); const h = process.argv[3]; const s = L.readState(h);" +
  " if (process.argv[4] === 'base') { s.kitBase = K.snapshot(h); delete s.kitChanged; } else K.audit(s, h); L.writeState(h, s); process.stdout.write(s.kitChanged || '');";
function kitRun(h, mode) {
  const r = cp.spawnSync(process.execPath, ['-e', RUN, h + '/.claude/hooks/flow-kit.js', h + '/.claude/hooks/flow-lib.js', h, mode || 'audit'], { encoding: 'utf8', env: process.env });
  assert.equal(r.status, 0, r.stderr); return r.stdout;
}
const T1 = { id: 'T1', title: 'hooks', files: ['src/workflow/hooks/flow-lib.js'], tests: ['src/workflow/hooks/test/x.test.js'], redSeen: true };
const T3 = { id: 'T3', title: 'guards', files: ['src/guards/inplan.js', 'src/team/**'], tests: ['src/guards/test/inplan.test.js'], redSeen: true };
/** The home's flow in build with its plan approved, then a replan opened (STATE replan --start: approval off, state.replan set). */
function replanOpen() {
  const h = installedHome();
  at(h, 'plan', { tasks: [T1, T3] }); kitRun(h, 'base');
  setState(h, { phase: 'build', current: 'T3', approvals: { plan: true, explain: false }, approvedPlan: L.planHash(h) });
  setState(h, { approvals: { plan: false, explain: false }, replan: { from: L.planHash(h), at: new Date().toISOString(), ready: false } });
  return h;
}
test('tamper check during a replan: a source the approved plan named changes with no alarm; one outside it is still reported', () => {
  let h = replanOpen();
  fs.appendFileSync(h + '/src/guards/inplan.js', '// edited by T3\n'); fs.appendFileSync(h + '/src/team/lib.js', '// edited by T3\n');
  assert.equal(kitRun(h), '', 'the approved plan named both');
  assert.equal(state(h).kitChanged, undefined);
  h = replanOpen();
  fs.appendFileSync(h + '/src/guards/other.js', '// not in the plan\n');
  assert.equal(kitRun(h), '../src/guards/other.js');
});

// ---- 3 and 4. the reply-format check is gone (plan pull request 6): a long reply with a filler closer ends the turn ----
const prose = (n) => Array.from({ length: n }, (_, i) => 'The parser reads line ' + (i + 1) + ' of the input file.').join('\n');
const BAD = prose(30) + '\nLet me know if you want more.';
function transcript(d, reply) {
  const f = d + '/session-1.jsonl';
  const lines = [{ type: 'user', message: { role: 'user', content: 'go' } }, { type: 'assistant', message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: reply }], stop_reason: 'end_turn' } }];
  fs.writeFileSync(f, lines.map((e) => JSON.stringify(e)).join('\n') + '\n'); return f;
}
test('a reply over 12 lines with a filler closer is not sent back: the Stop hook checks no reply format', () => {
  const d = project();
  const r = hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: 's1', transcript_path: transcript(d, BAD), stop_hook_active: false });
  assert.equal(r.code, 0, r.err);
  assert.equal(fs.existsSync(SRC + '/flow-style.js'), false);
});

// ---- 5. the replan line needs an approved plan ----
const REPLAN = /STATE replan --start/;
test('the "update the plan in place" line: shown in a flow with an approved plan, never in a bug flow', () => {
  const d = project(); at(d, 'build');
  assert.match(say(d, 'please also handle the empty file case').out, REPLAN);
  const b = project(); cli(b, 'start', 'bug', 'the parser drops the last line');
  setState(b, { phase: 'build', tasks: [{ id: 'T1', title: 'fix', files: ['src/p.js'], tests: ['src/_tests/p.test.js'], redSeen: true, locked: false }], current: 'T1' });
  const r = say(b, 'please also handle the empty file case');
  assert.equal(state(b).phase, 'build', r.out); assert.doesNotMatch(r.out, REPLAN);
});

// ---- 6. the install line at close: the content outside .claude/, not the diff against HEAD ----
const LINE = /Now run `node install\.js --home`/;
const CHANGED = /\[flow\] Files changed since the last green check: run the checks, then node install\.js --home/;
function gitHome() {
  const w = homeRepo(); fs.writeFileSync(w.home + '/install.js', '// the kit installer\n'); fs.writeFileSync(w.home + '/src.js', 'one\n');
  git(w.home, 'init', '-q'); commitAll(w.home, 'first'); return w;
}
test('outsideHash: a commit of the same files keeps the hash; a changed file, a new file or a .claude/ change behave as content', () => {
  const w = gitHome(); fs.writeFileSync(w.home + '/src.js', 'two\n');
  const was = HM.outsideHash(w.home);
  commitAll(w.home, 'the same content, committed');
  assert.equal(HM.outsideHash(w.home), was, 'a plain commit is no change');
  fs.mkdirSync(w.home + '/.claude', { recursive: true }); fs.writeFileSync(w.home + '/.claude/x.md', 'live copy\n');
  assert.equal(HM.outsideHash(w.home), was, '.claude/ does not count');
  fs.writeFileSync(w.home + '/src.js', 'three\n'); assert.notEqual(HM.outsideHash(w.home), was, 'a changed file');
  fs.writeFileSync(w.home + '/src.js', 'two\n'); assert.equal(HM.outsideHash(w.home), was, 'back as it was');
  fs.writeFileSync(w.home + '/new.js', ''); assert.notEqual(HM.outsideHash(w.home), was, 'a new file');
});
test('close: a commit after the last green check still gives the install line; a real change says so in one line', () => {
  let w = gitHome(); at(w.home, 'explain'); fs.writeFileSync(w.home + '/src.js', 'two\n');
  setState(w.home, { verified: true, verifiedOutside: HM.outsideHash(w.home) });
  commitAll(w.home, 'committed after the last verify');
  let r = hsay(w.home, w.home, 'ok');
  assert.equal(state(w.home).active, false, r.out); assert.match(r.out, LINE); assert.doesNotMatch(r.out, CHANGED);
  w = gitHome(); at(w.home, 'explain');
  setState(w.home, { verified: true, verifiedOutside: HM.outsideHash(w.home) });
  fs.writeFileSync(w.home + '/src.js', 'changed after the last verify\n');
  r = hsay(w.home, w.home, 'ok');
  assert.equal(state(w.home).active, false, r.out); assert.doesNotMatch(r.out, LINE); assert.match(r.out, CHANGED);
});

// ---- 9. the read-back starts unanswered: "Read-back: NOT ANSWERED" is not an answer ----
test('a copied answer with the read-back NOT ANSWERED is asked again, even with "your picks"', () => {
  for (const words of ['Read-back: NOT ANSWERED · Limit: 5 tries, 15 minutes', 'Read-back: NOT ANSWERED · your picks']) {
    const d = project(); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>');
    assert.equal(cli(d, 'asked').code, 0);
    const r = say(d, words);
    assert.match(r.out, /NOT ANSWERED/, words); assert.equal(state(d).answered, false, words);
  }
});
