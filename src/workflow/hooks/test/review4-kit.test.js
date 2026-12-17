'use strict';
const TMP = require('../../../../test/tmp.js');
// Fourth review, part 4: the tamper check. Whatever slips past the guard and changes the live kit or its settings during a flow
// is caught on the next user prompt and the next stop: approval and proof are void until the user types "kit ok".
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const cp = require('child_process');
const { fs, L, state, page, critic, TASKS, TRANSCRIPT } = require('./helper');
const SRC = path.resolve(__dirname, '..');
const U = require('../agentio-user-hooks');

/** A repo with its own live kit copy (.claude/hooks, build-page.js, the page parts, settings.json), like install.js makes it. */
function kitRepo() {
  const d = TMP.make('flowkit-').replace(/\\/g, '/');
  fs.mkdirSync(d + '/.claude/hooks', { recursive: true }); fs.mkdirSync(d + '/.claude/skills/flow', { recursive: true });
  for (const f of fs.readdirSync(SRC)) if (f.endsWith('.js')) fs.copyFileSync(SRC + '/' + f, d + '/.claude/hooks/' + f);
  for (const f of L.PAGE_FILES) { fs.mkdirSync(path.dirname(d + '/.claude/skills/flow/' + f), { recursive: true }); fs.copyFileSync(SRC + '/../skills/flow/' + f, d + '/.claude/skills/flow/' + f); } // build-page.js and every file of parts/
  // install.js also puts the independence guard beside the hooks, the model table in .claude/team/ and the roles in .claude/agents/.
  const KIT = path.resolve(SRC, '..', '..'); fs.copyFileSync(KIT + '/guards/independence.js', d + '/.claude/hooks/independence.js');
  fs.cpSync(KIT + '/guards', d + '/.claude/guards', { recursive: true, filter: (f) => !/independence\.js$|README\.md$/.test(f) }); // the launcher, its rules, the receipts
  fs.mkdirSync(d + '/.claude/team'); for (const f of ['lib.js', 'models.json']) fs.copyFileSync(KIT + '/team/' + f, d + '/.claude/team/' + f);
  fs.cpSync(KIT + '/team/roles', d + '/.claude/agents', { recursive: true });
  const s = {}; U.put(s, U.wanted('${CLAUDE_PROJECT_DIR}/.claude')); fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(s, null, 2));
  fs.writeFileSync(d + '/check.js', "process.exit(require('fs').existsSync('green') ? 0 : 1)");
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'k', scripts: { test: 'node check.js' } }));
  return d;
}
function run(d, file, input, args) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [d + '/.claude/hooks/' + file].concat(args || []), { cwd: d, input: JSON.stringify(Object.assign({ cwd: d }, input || {})), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const say = (d, prompt) => run(d, 'flow-turn.js', { hook_event_name: 'UserPromptSubmit', session_id: 'test-session', transcript_path: TRANSCRIPT, prompt });
const stop = (d) => run(d, 'flow-proof.js', { hook_event_name: 'Stop' });
const cli = (d, ...a) => run(d, 'flow-state.js', {}, a);
/** A feature flow at plan, with a page that matches the plan. */
function atPlan(d) {
  assert.equal(cli(d, 'start', 'feature', 'x').code, 0);
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(TASKS));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: TASKS.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  page(d); critic(d); const s = state(d); s.phase = 'plan'; L.writeState(d, s);
}
const LOUD = /KIT CHANGED DURING A FLOW: (.*)\. Approval and proof are void until the user says `kit ok`\./;

test('A6: a changed hook file voids approval until the user says kit ok', () => {
  const d = kitRepo(); atPlan(d);
  assert.doesNotMatch(say(d, 'hi').out, LOUD, 'nothing changed yet');
  fs.appendFileSync(d + '/.claude/hooks/flow-guard.js', '\n// slipped past the guard\n');
  let r = say(d, 'ok'); assert.match(r.out, LOUD); assert.match(LOUD.exec(r.out)[1], /flow-guard\.js/);
  assert.equal(r.out.split('\n').filter((l) => LOUD.test(l)).length, 1, 'one loud line');
  assert.equal(state(d).approvals.plan, false, 'no approval while the kit changed');
  fs.writeFileSync(d + '/.claude/hooks/flow-guard.js', fs.readFileSync(SRC + '/flow-guard.js')); // put back: still void, only the user clears it
  r = say(d, '/flow ok'); assert.match(r.out, LOUD); assert.equal(state(d).approvals.plan, false);
  r = say(d, 'kit ok'); assert.match(r.out, /kit/i); assert.doesNotMatch(r.out, LOUD);
  say(d, 'ok'); assert.equal(state(d).approvals.plan, true);
});
test('A6: settings changes count: a removed hook, a narrower matcher, disableAllHooks in settings.local.json', () => {
  for (const change of [
    (d) => { const s = JSON.parse(fs.readFileSync(d + '/.claude/settings.json', 'utf8')); delete s.hooks.Stop; fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(s)); },
    (d) => { const s = JSON.parse(fs.readFileSync(d + '/.claude/settings.json', 'utf8')); s.hooks.PreToolUse[0].matcher = 'Edit'; fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(s)); },
    (d) => fs.writeFileSync(d + '/.claude/settings.local.json', JSON.stringify({ disableAllHooks: true })),
    (d) => fs.appendFileSync(d + '/.claude/skills/flow/parts/look.css', '/* x */'),
    (d) => fs.appendFileSync(d + '/.claude/skills/flow/parts/plan.js', '\n// x\n'),
  ]) {
    const d = kitRepo(); atPlan(d); change(d);
    const r = say(d, 'ok'); assert.match(r.out, LOUD); assert.equal(state(d).approvals.plan, false);
  }
});
test('A6: the Stop hook and STATE next refuse while the kit changed', () => {
  const d = kitRepo(); atPlan(d); say(d, 'ok'); assert.equal(state(d).approvals.plan, true);
  const s = state(d); s.phase = 'build'; s.tasks.forEach((t) => { t.redSeen = true; }); L.writeState(d, s); fs.writeFileSync(d + '/green', '');
  fs.appendFileSync(d + '/.claude/hooks/flow-lib.js', '\n// x\n');
  const r = stop(d); assert.equal(r.code, 2); assert.match(r.err, LOUD); assert.equal(state(d).verified, false);
  const n = cli(d, 'next'); assert.notEqual(n.code, 0); assert.match(n.err, LOUD);
  say(d, 'kit ok'); assert.equal(stop(d).code, 0); assert.equal(cli(d, 'next').code, 0, 'advances after kit ok');
});
