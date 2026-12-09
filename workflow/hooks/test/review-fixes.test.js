'use strict';
// Review round 1 of the three-stops flow, hook fixes: the commit a flow opened on is recorded; a replan never raises KIT CHANGED for a
// file the approved plan named; extra "long answer" words come from agentio.config.json (style.longWords), none ship in the code; the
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
  for (const f of L.PAGE_FILES) fs.copyFileSync(SRC + '/../skills/flow/' + f, h + '/.claude/skills/flow/' + f);
  for (const f of ['guards/inplan.js', 'guards/other.js', 'team/lib.js']) { fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '// ' + f + '\n'); }
  return h;
}
const RUN = "const K = require(process.argv[1]); const L = require(process.argv[2]); const h = process.argv[3]; const s = L.readState(h);" +
  " if (process.argv[4] === 'base') { s.kitBase = K.snapshot(h); delete s.kitChanged; } else K.audit(s, h); L.writeState(h, s); process.stdout.write(s.kitChanged || '');";
function kitRun(h, mode) {
  const r = cp.spawnSync(process.execPath, ['-e', RUN, h + '/.claude/hooks/flow-kit.js', h + '/.claude/hooks/flow-lib.js', h, mode || 'audit'], { encoding: 'utf8', env: process.env });
  assert.equal(r.status, 0, r.stderr); return r.stdout;
}
const T1 = { id: 'T1', title: 'hooks', files: ['workflow/hooks/flow-lib.js'], tests: ['workflow/hooks/test/x.test.js'], redSeen: true };
const T3 = { id: 'T3', title: 'guards', files: ['guards/inplan.js', 'team/**'], tests: ['test/guards/inplan.test.js'], redSeen: true };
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
  fs.appendFileSync(h + '/guards/inplan.js', '// edited by T3\n'); fs.appendFileSync(h + '/team/lib.js', '// edited by T3\n');
  assert.equal(kitRun(h), '', 'the approved plan named both');
  assert.equal(state(h).kitChanged, undefined);
  h = replanOpen();
  fs.appendFileSync(h + '/guards/other.js', '// not in the plan\n');
  assert.equal(kitRun(h), '../guards/other.js');
});

// ---- 3 and 4. extra "long answer" words from the project's config ----
const prose = (n) => Array.from({ length: n }, (_, i) => 'The parser reads line ' + (i + 1) + ' of the input file.').join('\n');
const BAD = prose(30) + '\nLet me know if you want more.';
let made = 0;
function transcript(d, reply) {
  const f = d + '/session-' + (++made) + '.jsonl';
  const lines = [{ type: 'user', message: { role: 'user', content: 'go' } }, { type: 'assistant', message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: reply }], stop_reason: 'end_turn' } }];
  fs.writeFileSync(f, lines.map((e) => JSON.stringify(e)).join('\n') + '\n'); return f;
}
const stop = (d, sid, tp) => hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: sid, transcript_path: tp, stop_hook_active: false });
const prompt = (d, sid, text) => hook('flow-turn.js', d, { hook_event_name: 'UserPromptSubmit', session_id: sid, prompt: text });
// Hebrew is kept as base64 in this file: no Hebrew letter sits in the kit's files (scripts/facts-scan.js). "in detail" and
// "please explain in detail".
const heb = (b64) => Buffer.from(b64, 'base64').toString('utf8');
const IN_DETAIL = heb('15HXpNeZ16jXldeY'); const ASK = heb('15HXkden16nXlCDXlNeh15HXqCDXkdek15nXqNeV15g=');

test('the hook ships no Hebrew word, not even encoded: only the English phrases are in its code', () => {
  const code = fs.readFileSync(SRC + '/flow-style.js', 'utf8');
  assert.doesNotMatch(code, /base64/);
  assert.doesNotMatch(code, /\p{Script=Hebrew}/u);
});
test('style.longWords in agentio.config.json: a Hebrew "in detail" prompt skips the check; without the key the check runs', () => {
  const d = project(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ style: { longWords: [IN_DETAIL] } }));
  prompt(d, 's-he', ASK);
  assert.equal(stop(d, 's-he', transcript(d, BAD)).code, 0, 'the project asked for length in its own words');
  prompt(d, 's-he', 'thanks, now fix it');
  assert.equal(stop(d, 's-he', transcript(d, BAD)).code, 2, 'the next turn is checked again');
  const e = project(); prompt(e, 's-none', ASK);
  assert.equal(stop(e, 's-none', transcript(e, BAD)).code, 2, 'no config key: the same prompt is checked');
  const f = project(); fs.writeFileSync(f + '/agentio.config.json', JSON.stringify({ style: { longWords: IN_DETAIL } }));
  prompt(f, 's-str', ASK);
  assert.equal(stop(f, 's-str', transcript(f, BAD)).code, 2, 'not a list: ignored');
  const g = project(); prompt(g, 's-en', 'walk me through the parser');
  assert.equal(stop(g, 's-en', transcript(g, BAD)).code, 0, 'the English phrases need no config');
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
