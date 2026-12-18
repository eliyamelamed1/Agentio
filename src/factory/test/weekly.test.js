'use strict';
// weekly-check: the kit remembers when it last looked at what is new for coding agents and offers it again after a week, with no
// scheduler: one line on a prompt when due and no flow is open, nothing at all otherwise.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, cp, fcli, say, cli, L } = H;
const W = require(path.join(H.FACTORY, 'weekly.js'));
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2026-12-05T10:00:00Z');
const DUE_LINE = /^\[weekly-check\] Weekly check is due \(last: (\d{4}-\d{2}-\d{2}|never)\)\. Run the weekly-check skill in the background, then report\.$/m;
/** The engine's own text for the same prompt (flow-turn run alone): what the launcher says when no generic rule adds anything. */
const engineOnly = (d, prompt) => H.run(path.join(H.HOOKS, 'flow-turn.js'), [], { cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt, transcript_path: H.transcript(H.IDLE, 's1') }).out;
const rec = (d) => L.readJson(W.file(L, d), null);
const put = (d, r) => { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(W.file(L, d), JSON.stringify(r)); };

test('Fake clock: due after everyDays from the last run (or from first sight), never before a skip ends, at most once a day and once a session', () => {
  const every = 7;
  assert.deepEqual(W.decide(null, { now: T0, every }), { due: false, write: { since: new Date(T0).toISOString() } }, 'first sight starts the clock');
  const since = { since: new Date(T0).toISOString() };
  assert.equal(W.decide(since, { now: T0 + 6 * DAY, every }).due, false);
  assert.equal(W.decide(since, { now: T0 + 7 * DAY, every }).due, true);
  const ran = { lastRun: new Date(T0).toISOString() };
  assert.equal(W.decide(ran, { now: T0 + 7 * DAY - 1, every }).due, false); assert.equal(W.decide(ran, { now: T0 + 7 * DAY, every }).due, true);
  const skipped = Object.assign({}, ran, { skippedUntil: new Date(T0 + 10 * DAY).toISOString() });
  assert.equal(W.decide(skipped, { now: T0 + 8 * DAY, every }).due, false); assert.equal(W.decide(skipped, { now: T0 + 10 * DAY, every }).due, true);
  const offered = Object.assign({}, ran, { lastOffered: new Date(T0 + 8 * DAY).toISOString(), lastOfferedSession: 's1' });
  assert.equal(W.decide(offered, { now: T0 + 8 * DAY + 3600e3, every, session: 's2' }).offer, false, 'not twice the same day');
  assert.equal(W.decide(offered, { now: T0 + 9 * DAY, every, session: 's1' }).offer, false, 'not twice in one session');
  assert.equal(W.decide(offered, { now: T0 + 9 * DAY, every, session: 's2' }).offer, true, 'the next day, a new session');
  assert.equal(W.decide(ran, { now: T0 + 3 * DAY, every: 3 }).due, true, 'factory.weeklyCheck.everyDays');
});

test('When not due, the hooks add ZERO text: the launcher says exactly what the engine says', () => {
  const d = H.gitInit(H.project());
  const a = say(d, 'hello'); assert.equal(a.out, engineOnly(d, 'hello')); assert.ok(rec(d).since, 'first sight recorded');
  put(d, { lastRun: new Date(Date.now() - 2 * DAY).toISOString() });
  assert.equal(say(d, 'hello').out, engineOnly(d, 'hello')); assert.doesNotMatch(say(d, 'hello').out, /weekly/i);
});

test('Due and no flow open: one line, low priority, once; while a flow is open it waits', () => {
  const d = H.gitInit(H.project()); const last = new Date(Date.now() - 8 * DAY).toISOString(); put(d, { lastRun: last });
  cli(d, 'start', 'feature', 'x');
  assert.doesNotMatch(say(d, 'status?').out, /weekly/i, 'a flow is open: it waits'); assert.equal(rec(d).lastOffered, undefined);
  cli(d, 'next'); H.setState(d, { active: false });
  const r = say(d, 'hello'); assert.match(r.out, DUE_LINE); assert.equal(DUE_LINE.exec(r.out)[1], last.slice(0, 10));
  assert.equal((r.out.match(/^\[weekly-check\]/gm) || []).length, 1, 'one line');
  assert.doesNotMatch(say(d, 'hello again').out, /weekly/i, 'not twice in a day');
  const f = H.firings(d).filter((x) => x.rule === 'weekly-check'); assert.equal(f.length, 1); assert.equal(f[0].outcome, 'context');
});

test('done records the run (the CLI, an allowed command); failed records nothing; skip postpones 7 days with a receipt', () => {
  const d = H.gitInit(H.project()); put(d, { lastRun: new Date(Date.now() - 8 * DAY).toISOString() });
  const f = fcli(d, ['weekly-check', 'failed']); assert.equal(f.code, 0);
  assert.match(f.out, /^Not recorded: the weekly check is offered again next session \(at most once a day\)\.$/m);
  const done = fcli(d, ['weekly-check', 'done']); assert.equal(done.code, 0, done.err);
  assert.match(done.out, /^Weekly check recorded: \d{4}-\d{2}-\d{2}\. Next one due \d{4}-\d{2}-\d{2}\.$/m);
  assert.ok(Date.now() - Date.parse(rec(d).lastRun) < 60e3);
  assert.equal(H.bash(d, 'node ' + H.CLI + ' weekly-check done').code, 0, 'the guard lets the agent run it');
  const e = H.gitInit(H.project()); put(e, { lastRun: new Date(Date.now() - 8 * DAY).toISOString() });
  assert.match(say(e, 'hi').out, DUE_LINE);
  assert.doesNotMatch(say(e, 'skip').out, /Postponed|postponing/, 'a bare "skip", even right after the offer, is an ordinary message');
  assert.equal(rec(e).skippedUntil, undefined, 'nothing postponed');
  const s = say(e, 'skip weekly'); assert.match(s.out, /^\[flow\] Approved by the user's message: postponing the weekly check 7 days\.$/m);
  assert.match(s.out, /^\[weekly-check\] Postponed until \d{4}-\d{2}-\d{2}\.$/m);
  assert.ok(Date.parse(rec(e).skippedUntil) - Date.now() > 6.9 * DAY);
  assert.match(require(path.join(H.ROOT, 'src', 'guards', 'receipts.js')).list(e).pop().what, /postponing the weekly check/);
  const g = H.gitInit(H.project()); put(g, { lastRun: new Date().toISOString() });
  assert.doesNotMatch(say(g, 'skip').out, /weekly/i, 'a bare "skip" with nothing offered is an ordinary message');
  assert.match(say(g, 'weekly skip').out, /Postponed until/, '"weekly skip" works any time');
  assert.doesNotMatch(say(g, 'please weekly skip it').out, /Postponed until/, 'only as the whole message');
});

test('The record is per home, not per project: the CLI in a project of a home writes the home\'s', () => {
  const home = H.tmp('wkhome-'); fs.writeFileSync(home + '/agentio.config.json', '{"home": true}'); fs.mkdirSync(home + '/projects/app/.git', { recursive: true });
  assert.equal(W.rootOf(home + '/projects/app'), home); assert.equal(W.rootOf(home), home);
  const plain = H.gitInit(H.project()); fs.mkdirSync(plain + '/src'); assert.equal(W.rootOf(plain + '/src'), plain);
});

test('The weekly-check skill: report only, primary sources, depends-on.md lists what the kit reads from Claude Code', () => {
  const dir = path.join(H.FACTORY, 'weekly-check'); const skill = fs.readFileSync(dir + '/SKILL.md', 'utf8');
  assert.match(skill, /^name: weekly-check$/m); assert.match(skill, /^applies: any task$/m); assert.match(skill, /^description: .*any time/m);
  for (const re of [/REPORT ONLY/i, /never edit code/i, /200 words/, /config\.language/, /docs\/decisions/, /nothing new that changes anything/, /weekly-check done/, /weekly-check failed/]) assert.match(skill, re);
  const src = JSON.parse(fs.readFileSync(dir + '/sources.json', 'utf8'));
  assert.ok(src.sources.length >= 5); assert.ok(src.sources.every((s) => /^https:\/\//.test(s.url) && s.what));
  assert.ok(src.sources.slice(0, 3).every((s) => /code\.claude\.com|docs\.anthropic\.com|anthropic\.com/.test(s.url)), 'primary sources first');
  // Every hook input field and settings key the kit's code reads is on the list, so a change to one is looked for.
  const dep = fs.readFileSync(dir + '/depends-on.md', 'utf8'); const used = W.dependsOn(H.ROOT);
  assert.ok(used.inputFields.length >= 6 && used.settingsKeys.length >= 3 && used.events.length === 8, JSON.stringify(used));
  assert.deepEqual(used.events, require(path.join(H.ROOT, 'src', 'workflow', 'hooks', 'agentio-user-hooks.js')).EVENTS.slice().sort());
  for (const k of [].concat(used.inputFields, used.settingsKeys, used.events, used.frontmatter)) assert.match(dep, new RegExp('`' + k + '`'), k);
  // The two compaction moments: what their input holds (PreCompact: trigger, custom_instructions; SessionStart: source) and how text is added.
  for (const k of ['PreCompact', 'SessionStart', 'trigger', 'custom_instructions', 'source', 'additionalContext']) assert.match(dep, new RegExp('`' + k + '`'), k);
});
