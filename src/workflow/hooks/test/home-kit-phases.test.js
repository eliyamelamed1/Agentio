'use strict';
// The home's own flow builds the kit to the end: in verify and simplify a kit source named by ANY task of its approved plan may change
// (tests and build keep the current task's files). The live copy (.claude/), install.js and agentio.config.json stay locked in every
// phase, and review, retro and explain lock the kit sources again. The tamper check (flow-kit.js) of an installed kit leaves out only
// the sources beside it (../guards/, ../team/) the approved plan names: any other source, and the whole live copy, still raise the alarm.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, at, setState, state, homeRepo, hedit, L } = require('./helper');
const SRC = path.resolve(__dirname, '..');

function kitHome() {
  const w = homeRepo(); const h = w.home;
  for (const f of ['src/workflow/hooks/flow-guard.js', 'src/workflow/hooks/flow-lib.js', 'src/factory/trackers/github.js', 'src/guards/inplan.js', 'src/guards/other.js', 'install.js', '.claude/hooks/flow-guard.js', '.claude/settings.json']) {
    fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '');
  }
  return w;
}
const T1 = { id: 'T1', title: 'adapter', files: ['src/factory/trackers/github.js', 'src/workflow/hooks/flow-lib.js'], tests: ['src/factory/test/github.test.js'], redSeen: true };
// T2 names the live copy, the installer and the config too: being in the plan never unlocks those.
const T2 = { id: 'T2', title: 'guards', files: ['src/guards/inplan.js', 'install.js', 'agentio.config.json', '.claude/hooks/flow-guard.js'], tests: ['src/guards/test/inplan.test.js'], redSeen: true };
const ok = (h, f, why) => { const r = hedit(h, h, h + '/' + f, 'Write'); assert.equal(r.code, 0, why + ': ' + f + ' ' + r.err); };
const no = (h, f, why) => { const r = hedit(h, h, h + '/' + f, 'Write'); assert.equal(r.code, 2, why + ': ' + f); return r.err; };

for (const phase of ['simplify', 'verify']) {
  test('home flow in ' + phase + ': a kit source of any task of the plan may change; the rest of the kit stays locked', () => {
    const h = kitHome().home;
    at(h, 'build', { tasks: [T1, T2], current: 'T1' });
    setState(h, { phase });
    ok(h, 'src/guards/inplan.js', 'a file of another task than the current one');
    ok(h, 'src/workflow/hooks/flow-lib.js', 'a file of the current task');
    ok(h, 'src/guards/test/inplan.test.js', 'a test of the plan');
    for (const f of ['src/workflow/hooks/flow-guard.js', 'src/guards/other.js', 'src/factory/cards.js']) no(h, f, 'a kit source outside the plan');
    for (const f of ['.claude/hooks/flow-guard.js', '.claude/settings.json', 'install.js', 'agentio.config.json']) no(h, f, 'the live copy, the installer and the config stay locked');
  });
}
test('home flow in tests and build: still the current task\'s files only', () => {
  const h = kitHome().home;
  at(h, 'build', { tasks: [T1, T2], current: 'T1' });
  for (const phase of ['tests', 'build']) { setState(h, { phase }); no(h, 'src/guards/inplan.js', phase + ': another task\'s file'); }
  setState(h, { phase: 'build', current: 'T2' }); no(h, 'install.js', 'build: the installer stays locked even when the task names it');
});
test('home flow in build: the home\'s agentio.config.json opens for the current task that lists it, and only for it', () => {
  const h = kitHome().home;
  at(h, 'build', { tasks: [T1, T2], current: 'T2' });
  ok(h, 'agentio.config.json', 'the current task lists it');
  // The block of a file that stays locked names what is really open: the config, never the installer or the live copy.
  const err = no(h, 'install.js', 'the installer stays locked even when the task names it'); no(h, '.claude/hooks/flow-guard.js', 'so does the live copy');
  const open = /Open now: the kit sources of task T2 \(([^)]*)\)/.exec(err); assert.ok(open, err);
  assert.deepEqual(open[1].split(', '), ['src/guards/inplan.js', 'agentio.config.json', 'src/guards/test/inplan.test.js'], 'only what the guard lets through is listed as open');
  setState(h, { current: 'T1' }); no(h, 'agentio.config.json', 'another task than the current one lists it');
  setState(h, { current: 'T2', tasks: [T1, Object.assign({}, T2, { files: ['src/guards/inplan.js'] })] }); no(h, 'agentio.config.json', 'no task lists it');
  setState(h, { tasks: [T1, T2], approvals: { plan: false, explain: false } }); no(h, 'agentio.config.json', 'no approved plan');
});
test('home flow in review, retro or explain, or with no approved plan: the plan\'s kit sources are locked', () => {
  const h = kitHome().home;
  at(h, 'build', { tasks: [T1, T2], current: 'T1' });
  for (const phase of ['review', 'retro', 'explain']) {
    setState(h, { phase });
    const err = no(h, 'src/guards/inplan.js', phase);
    if (phase === 'review') assert.match(err, /kit cannot be changed/, 'review: the kit lock blocks it (the task rules would let it through)');
  }
  setState(h, { phase: 'simplify', approvals: { plan: false, explain: false } });
  no(h, 'src/guards/inplan.js', 'no approved plan');
});

// ---- the tamper check in an installed kit (KIT = <home>/.claude), the sources beside it ----
/** A home with its live kit copy in .claude/ and kit sources beside it (guards/, team/), like a home after install.js --home. */
function installedHome() {
  const h = homeRepo().home;
  fs.mkdirSync(h + '/.claude/hooks', { recursive: true }); fs.mkdirSync(h + '/.claude/skills/flow', { recursive: true });
  for (const f of fs.readdirSync(SRC)) if (f.endsWith('.js')) fs.copyFileSync(SRC + '/' + f, h + '/.claude/hooks/' + f);
  for (const f of L.PAGE_FILES) { fs.mkdirSync(path.dirname(h + '/.claude/skills/flow/' + f), { recursive: true }); fs.copyFileSync(SRC + '/../skills/flow/' + f, h + '/.claude/skills/flow/' + f); } // parts/ and parts/fonts/ too
  for (const f of ['src/guards/inplan.js', 'src/guards/other.js', 'src/team/lib.js', '.claude/guards/inplan.js']) {
    fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '// ' + f + '\n');
  }
  return h;
}
const T3 = { id: 'T3', title: 'guards', files: ['src/guards/inplan.js', 'src/team/**'], tests: ['src/guards/test/inplan.test.js'], redSeen: true };
// One hook run of the installed kit: 'base' takes the fingerprint as a flow does when it opens; else the audit of every prompt and stop.
const RUN = "const K = require(process.argv[1]); const L = require(process.argv[2]); const h = process.argv[3]; const s = L.readState(h);" +
  " if (process.argv[4] === 'base') { s.kitBase = K.snapshot(h); delete s.kitChanged; } else K.audit(s, h); L.writeState(h, s); process.stdout.write(s.kitChanged || '');";
function kitRun(h, mode) {
  const r = cp.spawnSync(process.execPath, ['-e', RUN, h + '/.claude/hooks/flow-kit.js', h + '/.claude/hooks/flow-lib.js', h, mode || 'audit'], { encoding: 'utf8', env: process.env });
  assert.equal(r.status, 0, r.stderr); return r.stdout;
}
/** The home's flow opened (fingerprint taken at plan, before any approval), then its plan approved. */
function approvedFlow() {
  const h = installedHome();
  at(h, 'plan', { tasks: [T1, T3] }); kitRun(h, 'base');
  setState(h, { phase: 'build', current: 'T3', approvals: { plan: true, explain: false } });
  return h;
}

test('tamper check: a source beside the installed kit that the approved plan names changes with no alarm', () => {
  const h = approvedFlow();
  fs.appendFileSync(h + '/src/guards/inplan.js', '// edited by T3\n'); fs.appendFileSync(h + '/src/team/lib.js', '// edited by T3\n');
  fs.writeFileSync(h + '/src/guards/new-in-plan.js', ''); // not named: a new guards/ source outside the plan
  assert.equal(kitRun(h), '../src/guards/new-in-plan.js', 'only the source outside the plan is reported');
});
test('tamper check: plan files aside, a source outside the plan and the live copy still raise the alarm', () => {
  let h = approvedFlow();
  fs.appendFileSync(h + '/src/guards/inplan.js', '// edited by T3\n'); fs.appendFileSync(h + '/src/guards/other.js', '// slipped past\n');
  assert.equal(kitRun(h), '../src/guards/other.js');
  h = approvedFlow();
  fs.appendFileSync(h + '/.claude/guards/inplan.js', '// the live copy\n');
  assert.equal(kitRun(h), 'guards/inplan.js', 'the live copy of a plan file is the kit itself');
  h = approvedFlow();
  fs.appendFileSync(h + '/.claude/hooks/flow-guard.js', '\n// the live hook\n');
  assert.equal(kitRun(h), 'hooks/flow-guard.js');
});
test('tamper check: a plan file changed before the plan was approved is reported, and stays reported after the approval', () => {
  const h = installedHome();
  at(h, 'plan', { tasks: [T1, T3] }); kitRun(h, 'base');
  fs.appendFileSync(h + '/src/guards/inplan.js', '// before approval\n');
  assert.equal(kitRun(h), '../src/guards/inplan.js', 'no approved plan: everything is fingerprinted');
  setState(h, { phase: 'build', current: 'T3', approvals: { plan: true, explain: false } });
  assert.equal(kitRun(h), '../src/guards/inplan.js', 'sticky: only the user\'s kit ok clears it');
  assert.equal(state(h).kitChanged, '../src/guards/inplan.js');
});
