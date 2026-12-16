'use strict';
// The factory as a user gets it: a real install, then the INSTALLED factory CLI, launcher, flow-state.js and page builder take one
// card from intake to done, through the three stops. A file the installer leaves out shows up here as a failing step.
const test = require('node:test'); const assert = require('node:assert');
const K = require('./helper');
const { fs, path, cp } = K;
const FX = path.join(K.ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(FX, n + '.json'), 'utf8'));
const BODY = {
  Problem: '- Anyone can try passwords on an account without limit.',
  Acceptance: '- Given 5 failed logins in 15 minutes, when the user tries again, then the login is refused.\n- Lock check → src/_tests/login.test.js passes',
  'Not doing': '- A reset link by email.', 'What else can break': '- The login route → its tests stay green', 'Open questions': '- none',
};
function fill(f) { let t = fs.readFileSync(f, 'utf8'); for (const [h, v] of Object.entries(BODY)) t = t.replace(new RegExp('(^## ' + h + '[ \\t]*\\r?\\n)(?:(?!^## )[\\s\\S])*', 'm'), (m, head) => head + v + '\n\n'); fs.writeFileSync(f, t); }
const status = (f) => /^status: (.*)$/m.exec(fs.readFileSync(f, 'utf8'))[1];
const field = (f, k) => (new RegExp('^' + k + ':[ \\t]*(.*)$', 'm').exec(fs.readFileSync(f, 'utf8')) || [])[1];
/** The installed factory CLI from the project folder. */
function fc(kit, args, env) {
  const r = cp.spawnSync(process.execPath, [kit.claude + '/factory/cli.js'].concat(args), { cwd: kit.proj, encoding: 'utf8', env: K.cleanEnv(Object.assign({ CLAUDE_PROJECT_DIR: kit.root }, env || {})) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function page(kit, kind, data) {
  fs.writeFileSync(kit.proj + '/.flow/' + kind + '.json', JSON.stringify(data));
  const r = cp.spawnSync(process.execPath, [kit.claude + '/skills/flow/build-page.js', kind], { cwd: kit.proj, encoding: 'utf8', env: K.cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }) });
  assert.equal(r.status, 0, kind + ': ' + r.stderr); return fs.readFileSync(kit.proj + '/.flow/' + kind + '.html', 'utf8');
}
const ok = (r, what) => { assert.equal(r.code, 0, what + ': ' + r.err + r.out); return r; };
function enable(kit, extra) {
  const f = kit.proj + '/agentio.config.json'; const c = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  c.factory = Object.assign({ enabled: true }, extra || {}); fs.writeFileSync(f, JSON.stringify(c, null, 2));
}
const TASKS = [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'] }];
function planReady(kit) {
  fs.writeFileSync(kit.proj + '/.flow/tasks.json', JSON.stringify(TASKS));
  fs.writeFileSync(kit.proj + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: TASKS.map((x) => ({ id: x.id, files: x.files.concat(x.tests) })) }));
  fs.writeFileSync(kit.proj + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + kit.L.planHash(kit.proj) + '"></head></html>');
  ok(K.write(kit, '.flow/PLAN-CRITIC.md', K.sig('definition-checker', 'plan', K.hashOf(kit, 'plan')) + '- no finding\n', 'definition-checker-1'), 'critic');
}

test('Installed kit: the factory\'s code, both skills, its templates and the weekly rule are in place', () => {
  for (const kit of [K.install('repo'), K.install('home')]) {
    for (const f of ['factory/cli.js', 'factory/lib.js', 'factory/cards.js', 'factory/weekly.js', 'factory/trackers/jira.js', 'factory/trackers/none.js', 'factory/templates/card.md', 'factory/templates/risk-tiers.json',
      'skills/factory/SKILL.md', 'skills/factory/rubric.md', 'skills/factory/risk-tiers.md', 'skills/weekly-check/SKILL.md', 'skills/weekly-check/sources.json', 'skills/weekly-check/depends-on.md', 'guards/rules/weekly-check.js', 'hooks/flow-decisions.js'])
      assert.ok(fs.existsSync(kit.claude + '/' + f), kit.mode + ': ' + f);
    assert.equal(fs.existsSync(kit.claude + '/factory/README.md'), false, 'the README stays in the kit');
    const chk = cp.spawnSync(process.execPath, [path.join(K.ROOT, 'install.js'), '--check', kit.root], { encoding: 'utf8', env: K.cleanEnv() });
    if (kit.mode === 'repo') assert.equal(chk.status, 0, chk.stderr);
  }
});

function cardToDone(kit) {
  enable(kit);
  const n = ok(fc(kit, ['new', 'Add login']), 'new'); const file = kit.proj + '/' + /created: (\S+)/.exec(n.out)[1]; fill(file);
  ok(fc(kit, ['set', '1', 'tier', 'medium']), 'tier');
  assert.match(ok(fc(kit, ['start', '1']), 'start').out, /Flow opened\. Type: feature\./);
  // Stop 1, the intake round: the questions page with the understanding score, the user's answers.
  const q = page(kit, 'questions', Object.assign(fx('questions'), { understanding: { score: 72, bar: 90, unknown: ['Who may unlock'] } }));
  assert.match(q, /Understanding 72% · bar 90%/);
  ok(K.cli(kit, 'asked'), 'asked'); K.say(kit, 'Limit: 5 tries · Message: minutes left');
  ok(K.cli(kit, 'next'), 'questions → plan'); assert.equal(status(file), 'ready');
  // Stop 2, Gate A: the plan page.
  planReady(kit); assert.match(K.say(kit, 'ok').out, /Approved by the user's message: the plan/); assert.equal(status(file), 'building');
  ok(K.cli(kit, 'next'), 'plan → tests');
  ok(K.write(kit, 'src/_tests/login.test.js', "require('node:test')('login', () => {});\n"), 'test'); ok(K.cli(kit, 'red'), 'red'); ok(K.cli(kit, 'next'), 'tests → build');
  ok(K.write(kit, 'src/login.js', 'module.exports = 1;\n'), 'build'); ok(K.stop(kit), 'green');
  for (const ph of ['build', 'simplify', 'verify']) ok(K.cli(kit, 'next'), ph);
  // Tier medium: the code and security lenses, each its own record by a different reviewer agent.
  const body = 'RESULT: PASS\n## Fix\nno findings\n## Skipped\n'; const s1 = K.sig('codebase-owner', 'code', K.hashOf(kit, 'code'));
  ok(K.write(kit, '.flow/REVIEW.md', s1 + 'Lens: code\n' + body, 'codebase-owner-1'), 'code lens');
  assert.match(K.cli(kit, 'next').err, /tier medium needs the review lenses code, security, .*\.flow\/REVIEW-security\.md \(security lens\) is missing/);
  ok(K.write(kit, '.flow/REVIEW-security.md', s1 + 'Lens: security\n' + body, 'codebase-owner-2'), 'security lens'); ok(K.cli(kit, 'next'), 'review → retro');
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- one lesson\n');
  fs.writeFileSync(kit.proj + '/.flow/decision.json', JSON.stringify({ title: 'Lock after five failed logins', decisions: ['Lock for 15 minutes after 5 failures'], why: 'Stops guessing.', rejected: ['No limit'] }));
  assert.match(ok(K.cli(kit, 'decision'), 'decision').out, /^Decision kept: docs\/decisions\/\d{4}-\d{2}-\d{2}-lock-after-five-failed-logins\.md/m);
  ok(K.cli(kit, 'pace', '--none', 'the pace retro is not under test here'), 'pace');
  ok(K.cli(kit, 'verify'), 'a full run after the flow\'s records'); ok(K.cli(kit, 'next'), 'retro → explain'); assert.equal(status(file), 'gate-b');
  // Stop 3, Gate B: the explain page with the acceptance proof and the receipts.
  const acc = BODY.Acceptance.split('\n').map((l, i) => ({ item: l.replace(/^- /, ''), proven: true, how: i ? 'login.test.js passes' : 'manual: 6th try refused' }));
  const x = page(kit, 'explain', Object.assign(fx('explain'), { acceptance: acc, notVerified: ['The real database', 'e2e: not run (no command)'] }));
  assert.match(x, /Acceptance: 2 of 2 proven/); assert.match(x, /the plan of project [^"]*","ok"/); assert.match(x, /Decision kept: docs\/decisions\//);
  assert.match(K.say(kit, 'ok').out, /Approved by the user's message: the result \(explain page\)/);
  assert.equal(status(file), 'done'); assert.equal(K.state(kit).active, false);
  const idx = fs.readFileSync(kit.proj + '/docs/decisions/INDEX.md', 'utf8'); assert.match(idx, /Lock after five failed logins/);
  return file;
}
test('Installed kit, repo mode: one card from intake to done through the three stops, files only', () => {
  const kit = K.install('repo'); const file = cardToDone(kit);
  assert.equal(field(file, 'tracker'), ''); assert.equal(field(file, 'trackerPending'), undefined);
});
test('Installed kit, home mode: the same card in projects/app', () => { cardToDone(K.install('home')); });

test('Installed kit: with Jira in the config the card\'s ticket is created and moved (a local stand-in for Jira)', async () => {
  const calls = K.tmp('jiracalls-') + '/calls.jsonl'; fs.writeFileSync(calls, '');
  const srv = cp.spawn(process.execPath, [path.join(K.ROOT, 'src', 'factory', 'test', 'fake-jira.js'), calls], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise((res, rej) => { srv.stdout.on('data', (b) => { const m = /port (\d+)/.exec(String(b)); if (m) res(m[1]); }); srv.on('exit', rej); });
    const kit = K.install('repo'); const env = { T_USER: 'me@example.com', T_TOKEN: 'test-only' };
    enable(kit, { tracker: { type: 'jira', baseUrl: 'http://127.0.0.1:' + port, project: 'PROJ', userEnv: 'T_USER', tokenEnv: 'T_TOKEN', statusMap: { building: 'In Progress', 'gate-b': 'In Review', done: 'Done' } } });
    const n = ok(fc(kit, ['new', 'Add login'], env), 'new'); assert.match(n.out, /Ticket PROJ-1: http:\/\/127\.0\.0\.1:\d+\/browse\/PROJ-1/);
    const file = kit.proj + '/' + /created: (\S+)/.exec(n.out)[1]; fill(file); fc(kit, ['set', '1', 'tier', 'low']); ok(fc(kit, ['start', '1']), 'start');
    page(kit, 'questions', Object.assign(fx('questions'), { understanding: { score: 95, bar: 90, unknown: [] } })); ok(K.cli(kit, 'asked'), 'asked'); K.say(kit, 'Limit: 5 tries');
    ok(K.cli(kit, 'next'), 'questions'); planReady(kit); K.say(kit, 'ok'); assert.equal(field(file, 'trackerPending'), 'building');
    assert.match(ok(fc(kit, ['sync'], env), 'sync').out, /^PROJ-1: To Do → In Progress$/m); assert.equal(field(file, 'trackerPending'), undefined);
    const st = K.state(kit); st.phase = 'explain'; kit.L.writeState(kit.proj, st); ok(K.cli(kit, 'decision', '--none', 'x'), 'none');
    fs.writeFileSync(kit.proj + '/.flow/explain.html', '<html>'); assert.match(K.say(kit, 'ok').out, /Run: node .*cli\.js" sync/);
    assert.match(ok(fc(kit, ['sync'], env), 'sync 2').out, /^PROJ-1: In Progress → Done$/m);
    const got = fs.readFileSync(calls, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(got.filter((c) => c.method === 'POST').map((c) => c.url + ' ' + JSON.stringify(c.body)), [
      '/rest/api/3/issue {"fields":{"project":{"key":"PROJ"},"summary":"Add login","issuetype":{"name":"Task"}}}',
      '/rest/api/3/issue/PROJ-1/transitions {"transition":{"id":"21"}}', '/rest/api/3/issue/PROJ-1/transitions {"transition":{"id":"41"}}']);
    assert.ok(got.every((c) => c.auth === 'Basic ' + Buffer.from('me@example.com:test-only').toString('base64')));
    assert.doesNotMatch(fs.readFileSync(kit.proj + '/agentio.config.json', 'utf8') + fs.readFileSync(file, 'utf8'), /test-only/, 'the token is in no file');
  } finally { srv.kill(); }
});

test('Installed kit: the weekly check adds nothing until due, then one line; the factory code is protected during a flow', () => {
  const kit = K.install('repo'); const W = require(kit.claude + '/factory/weekly.js');
  assert.doesNotMatch(K.say(kit, 'hello').out, /weekly/i);
  fs.writeFileSync(W.file(kit.L, kit.root), JSON.stringify({ lastRun: new Date(Date.now() - 8 * 864e5).toISOString() }));
  assert.match(K.say(kit, 'hello').out, /^\[weekly-check\] Weekly check is due/m);
  assert.equal(K.bash(kit, 'node .claude/factory/cli.js weekly-check done').code, 0, 'allowed');
  assert.match(fc(kit, ['weekly-check', 'done']).out, /^Weekly check recorded/m);
  K.cli(kit, 'start', 'feature', 'x');
  const e = K.pre(kit, 'Edit', { file_path: kit.claude + '/factory/lib.js', old_string: "'use strict';", new_string: "'use strict'; // x" });
  assert.equal(e.code, 2, 'the factory code is kit code: locked while a flow is open'); assert.match(e.err, /kit/);
  const env = K.cleanEnv(); env.HOME = K.tmp('ctxhome-'); env.USERPROFILE = env.HOME;
  const c = cp.spawnSync(process.execPath, [path.join(K.ROOT, 'src', 'guards', 'context.js'), kit.root], { encoding: 'utf8', env }); assert.equal(c.status, 0, c.stdout + c.stderr);
});
