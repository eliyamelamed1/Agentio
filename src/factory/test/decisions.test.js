'use strict';
// Decisions are kept, plans are not (docs/decisions/0006): every flow ends with ONE decision record in the project, or an explicit
// "no decision". The kit's own records and a project's share one library (workflow/hooks/flow-decisions.js).
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, cp, cli, say, state, setState } = H;
const D = require(path.join(H.ROOT, 'src', 'workflow', 'hooks', 'flow-decisions.js'));
const DRAFT = { title: 'Lock accounts in the database, not in memory', decisions: ['Count failed logins per account in the database', 'Lock for 15 minutes after 5 failures'], why: 'A memory counter resets on every deploy and is not shared between servers.', rejected: ['An in-memory counter', 'A lock per address'] };
/** A plain feature flow (no factory) in a git project, at retro with RETRO.md written. */
function atRetro(cfg) {
  const d = H.project(cfg); fs.writeFileSync(d + '/green', ''); H.gitInit(d); cli(d, 'start', 'feature', 'add login'); // green: its tests pass
  setState(d, { phase: 'retro', tasks: H.TASKS.map((t) => Object.assign({ redSeen: true }, t)), current: 'T1', pace: { none: 'the pace retro is not under test here' } });
  fs.writeFileSync(d + '/.flow/RETRO.md', '- a lesson\n'); return d;
}
const today = () => new Date().toISOString().slice(0, 10);

test('src/scripts/decisions.js and the flow use one library; the kit index is unchanged by the move', () => {
  const S = require(path.join(H.ROOT, 'src', 'scripts', 'decisions.js'));
  assert.equal(S.list, D.list); assert.equal(S.check, D.check);
  assert.match(fs.readFileSync(path.join(H.ROOT, 'src', 'scripts', 'decisions.js'), 'utf8'), /require\(.*flow-decisions/);
  assert.deepEqual(D.check(path.join(H.ROOT, 'docs', 'decisions')), []);
});

test('At the end of a flow the engine writes ONE decision record into the project (5–10 lines) and regenerates its index', () => {
  const d = atRetro(); fs.writeFileSync(d + '/.flow/decision.json', JSON.stringify(DRAFT));
  const r = cli(d, 'decision'); assert.equal(r.code, 0, r.err);
  const rel = 'docs/decisions/' + today() + '-lock-accounts-in-the-database-not-in-memory.md';
  assert.match(r.out, new RegExp('^Decision kept: ' + rel.replace(/\./g, '\\.') + ' \\(index: docs/decisions/INDEX\\.md\\)\\.$', 'm'));
  const text = fs.readFileSync(d + '/' + rel, 'utf8'); const lines = text.trim().split('\n');
  assert.ok(lines.length >= 5 && lines.length <= 10, lines.length + ' lines');
  assert.match(text, /^# Lock accounts in the database, not in memory$/m);
  assert.match(text, /^- \*\*Decision:\*\* Count failed logins per account in the database; Lock for 15 minutes after 5 failures$/m);
  assert.match(text, /^- \*\*Why:\*\* A memory counter/m); assert.match(text, /^- \*\*Rejected:\*\* An in-memory counter; A lock per address$/m);
  assert.match(text, new RegExp('^- \\*\\*Date:\\*\\* ' + today() + '$', 'm'));
  assert.equal(fs.readFileSync(d + '/docs/decisions/INDEX.md', 'utf8'), D.indexText(D.list(d + '/docs/decisions'), D.PROJECT_BY));
  assert.deepEqual(D.check(d + '/docs/decisions', D.PROJECT_BY), []);
  assert.deepEqual(state(d).decision, { file: rel });
  assert.match(cli(d, 'decision').err, /a decision is already recorded for this flow: docs\/decisions\//);
  // The engine's own write is no change "outside the task": the scope seal holds and the flow moves on.
  assert.doesNotMatch(say(d, 'status?').out, /CHANGED OUTSIDE THE TASK|SEAL BROKEN/);
  { const v = cli(d, 'verify'); assert.equal(v.code, 0, 'a full run after the flow\'s records: ' + v.err); }
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'explain');
});

test('A flow cannot close without its record or an explicit "no decision"; the reason is kept', () => {
  const d = atRetro();
  const r = cli(d, 'next'); assert.equal(r.code, 1); assert.match(r.err, /no decision record yet/);
  const none = cli(d, 'decision', '--none', 'a typo fix, nothing was decided'); assert.equal(none.code, 0, none.err);
  assert.match(none.out, /^No decision recorded: a typo fix, nothing was decided\. The explain page says so\.$/m);
  assert.deepEqual(state(d).decision, { none: 'a typo fix, nothing was decided' }); assert.equal(fs.existsSync(d + '/docs/decisions'), false);
  assert.match(cli(atRetro(), 'decision', '--none').err, /give the reason: decision --none "<reason>"/);
  // A flow already at its explain stop with no record (opened before this rule) is not approved either.
  const e = atRetro(); setState(e, { phase: 'explain' }); fs.writeFileSync(e + '/.flow/explain.html', '<html>');
  assert.match(say(e, 'ok').out, /Nothing was approved: this flow has no decision record yet/); assert.equal(state(e).active, true);
  cli(e, 'decision', '--none', 'nothing'); assert.match(say(e, 'ok').out, /Approved by the user's message: the result/);
});

test('decision.json is checked: title, 1–3 decisions, why, rejected; the card id is added by the engine; paths.decisions is honoured', () => {
  const d = atRetro({ paths: { decisions: 'adr' } });
  fs.writeFileSync(d + '/.flow/decision.json', JSON.stringify({ title: '', decisions: [], why: '' }));
  const r = cli(d, 'decision'); assert.equal(r.code, 1);
  for (const re of [/title is missing/, /decisions must list 1 to 3 decisions/, /why is missing/, /rejected must be a list/]) assert.match(r.err, re);
  fs.writeFileSync(d + '/.flow/decision.json', JSON.stringify(Object.assign({}, DRAFT, { rejected: [] })));
  setState(d, { card: { id: '0007', tier: 'low', file: 'backlog/0007-x.md' } });
  assert.equal(cli(d, 'decision').code, 0);
  const f = fs.readdirSync(d + '/adr').find((x) => x !== 'INDEX.md'); const text = fs.readFileSync(d + '/adr/' + f, 'utf8');
  assert.match(text, /^- \*\*Rejected:\*\* none considered$/m); assert.match(text, /^- \*\*Card:\*\* 0007$/m);
});

test('The kit\'s numbered records and a project\'s dated ones are read by the same code', () => {
  const t = H.tmp('decs-'); fs.writeFileSync(t + '/0001-a.md', '# 0001 First\n\n- **Decision:** a.\n- **Why:** b.\n- **Rejected:** c.\n- **Date:** 2026-01-01\n');
  fs.writeFileSync(t + '/2026-02-03-second-one.md', '# Second one\n\n- **Decision:** a.\n- **Why:** b.\n- **Rejected:** c.\n- **Date:** 2026-02-03\n');
  assert.deepEqual(D.list(t).map((r) => [r.id, r.title]), [['0001', 'First'], ['2026-02-03-second-one', 'Second one']]);
});

test('At the start of a flow the agent is pointed to the decisions index: read it first, never re-ask or re-propose', () => {
  const d = H.gitInit(H.project()); fs.mkdirSync(d + '/docs/decisions', { recursive: true });
  fs.writeFileSync(d + '/docs/decisions/2026-01-01-x.md', '# X\n\n- **Decision:** a.\n- **Why:** b.\n- **Rejected:** c.\n- **Date:** 2026-01-01\n');
  fs.writeFileSync(d + '/docs/decisions/INDEX.md', D.indexText(D.list(d + '/docs/decisions'), D.PROJECT_BY));
  const r = cli(d, 'start', 'feature', 'x'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Decisions: docs\/decisions\/INDEX\.md \(1\)\. Read it before asking: never ask what is decided, never propose what was rejected\.$/m);
  assert.doesNotMatch(r.out, /^Knowledge map:/m, 'no docs/README.md, no map line');
  const m = H.gitInit(H.project()); fs.mkdirSync(m + '/docs'); fs.writeFileSync(m + '/docs/README.md', '# Map\n\n## Vision\n\n- Tests never block the work.\n- Few rules.\n\n## Read first\n\n- not vision\n');
  const rm = cli(m, 'start', 'feature', 'y'); assert.match(rm.out, /^Knowledge map: docs\/README\.md\. Read it first/m); assert.doesNotMatch(rm.out, /^Decisions:/m);
  assert.match(rm.out, /^Vision \(a plan that goes against a line says so in spec\.against\):\n- Tests never block the work\.\n- Few rules\.$/m); assert.doesNotMatch(rm.out, /not vision/);
  const e = H.gitInit(H.project()); assert.doesNotMatch(cli(e, 'start', 'feature', 'x').out, /^Decisions:/m, 'no index, no line');
  const skill = fs.readFileSync(path.join(H.ROOT, 'src', 'workflow', 'skills', 'flow', 'SKILL.md'), 'utf8');
  assert.match(skill, /decisions index/i); assert.match(skill, /throwaway/i);
});

test('Plans are throwaway: .flow/ is never committed (the kit ignores it, and every project gets .flow/.gitignore)', () => {
  assert.ok(fs.readFileSync(path.join(H.ROOT, '.gitignore'), 'utf8').split(/\r?\n/).includes('.flow/'));
  const d = H.gitInit(H.project()); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/plan.json', '{}');
  assert.equal(fs.readFileSync(d + '/.flow/.gitignore', 'utf8'), '*\n');
  const st = cp.spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: d, encoding: 'utf8' }).stdout;
  assert.doesNotMatch(st, /\.flow/, st);
});

test('In a home, a project without its own paths.<name> uses the home\'s; it never takes the home\'s factory settings', () => {
  const home = H.tmp('dechome-'); fs.writeFileSync(home + '/agentio.config.json', JSON.stringify({ home: true, paths: { decisions: 'adr' }, factory: { enabled: true } }));
  const app = home + '/projects/app'; fs.mkdirSync(app, { recursive: true });
  assert.equal(D.relDir(app), 'adr', 'the home\'s paths.decisions'); assert.equal(H.L.setting(app, 'paths.decisions'), 'adr');
  assert.deepEqual(H.L.factoryConfig(app), {}, 'the home\'s factory does not reach a project');
  fs.writeFileSync(app + '/agentio.config.json', JSON.stringify({ paths: { decisions: 'docs/adr' } }));
  assert.equal(D.relDir(app), 'docs/adr', 'its own wins'); assert.deepEqual(H.L.factoryConfig(app), {}, 'nor with paths of its own');
  fs.writeFileSync(app + '/agentio.config.json', JSON.stringify({ paths: { decisions: '../outside' } })); assert.equal(D.relDir(app), 'docs/decisions', 'never outside the project');
  const lone = H.tmp('declone-'); assert.equal(D.relDir(lone), 'docs/decisions');
});

test('.flow/.gitignore ("*") is made only when the repo tracks nothing under .flow/, and an existing one is never overwritten', () => {
  const a = H.gitInit(H.project()); cli(a, 'start', 'feature', 'x'); assert.equal(fs.readFileSync(a + '/.flow/.gitignore', 'utf8'), '*\n');
  const b = H.project(); fs.mkdirSync(b + '/.flow'); fs.writeFileSync(b + '/.flow/notes.md', 'kept in git\n'); H.gitInit(b);
  cli(b, 'start', 'feature', 'x'); assert.equal(fs.existsSync(b + '/.flow/.gitignore'), false, 'the repo tracks .flow/notes.md');
  assert.equal(H.git(b, 'status --porcelain .flow/notes.md').stdout, '', 'its changes stay visible to git, untouched');
  const c = H.project(); fs.mkdirSync(c + '/.flow'); fs.writeFileSync(c + '/.flow/.gitignore', 'state.json\n'); H.gitInit(c);
  cli(c, 'start', 'feature', 'x'); assert.equal(fs.readFileSync(c + '/.flow/.gitignore', 'utf8'), 'state.json\n');
});
