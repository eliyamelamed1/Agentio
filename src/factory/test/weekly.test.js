'use strict';
// weekly-check: the kit remembers when it last looked at what is new for coding agents and offers it again after a week, with no
// scheduler: one line on a prompt when due and no flow is open, nothing at all otherwise.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, fcli } = H; const K = require(path.join(H.FACTORY, 'kit.js'));
const W = require(path.join(H.FACTORY, 'weekly.js'));
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2026-12-05T10:00:00Z');
const rec = (d) => K.readJson(W.file(K, d), null);
const put = (d, r) => { fs.mkdirSync(K.stateHome(), { recursive: true }); fs.writeFileSync(W.file(K, d), JSON.stringify(r)); };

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

test('done records the run; failed records nothing; status says when it is due', () => {
  const d = H.project({}); put(d, { lastRun: new Date(Date.now() - 8 * DAY).toISOString() });
  const f = fcli(d, ['weekly-check', 'failed']); assert.equal(f.code, 0);
  assert.match(f.out, /^Not recorded: the weekly check stays due\.$/m);
  assert.match(fcli(d, ['weekly-check', 'status']).out, /^Weekly check: last run \d{4}-\d{2}-\d{2}; due \d{4}-\d{2}-\d{2} \(every 7 days\)\.$/m);
  const done = fcli(d, ['weekly-check', 'done']); assert.equal(done.code, 0, done.err);
  assert.match(done.out, /^Weekly check recorded: \d{4}-\d{2}-\d{2}\. Next one due \d{4}-\d{2}-\d{2}\.$/m);
  assert.ok(Date.now() - Date.parse(rec(d).lastRun) < 60e3);
  assert.equal(fcli(d, ['weekly-check', 'bogus']).code, 1);
  const off = H.project(null); assert.equal(fcli(off, ['weekly-check', 'done']).code, 0, 'works with the factory off, like the skill');
});

test('The record is per home, not per project: the CLI in a project of a home writes the home\'s', () => {
  const home = H.tmp('wkhome-'); fs.writeFileSync(home + '/agentio.config.json', '{"home": true}'); fs.mkdirSync(home + '/projects/app/.git', { recursive: true });
  const n = (p) => String(p).replace(/\\/g, '/');
  assert.equal(W.rootOf(home + '/projects/app'), n(home)); assert.equal(W.rootOf(home), n(home));
  const plain = H.project({}); fs.mkdirSync(plain + '/src'); assert.equal(W.rootOf(plain + '/src'), n(plain));
});

test('The weekly-check skill: report only, primary sources, depends-on.md lists what the kit reads from Claude Code', () => {
  const dir = path.join(H.FACTORY, 'weekly-check'); const skill = fs.readFileSync(dir + '/SKILL.md', 'utf8');
  assert.match(skill, /^name: weekly-check$/m); assert.match(skill, /^applies: any task$/m); assert.match(skill, /^description: .*any time/m);
  for (const re of [/REPORT ONLY/i, /never edit code/i, /200 words/, /config\.language/, /docs\/decisions/, /nothing new that changes anything/, /weekly-check done/, /weekly-check failed/]) assert.match(skill, re);
  const src = JSON.parse(fs.readFileSync(dir + '/sources.json', 'utf8'));
  assert.ok(src.sources.length >= 5); assert.ok(src.sources.every((s) => /^https:\/\//.test(s.url) && s.what));
  assert.ok(src.sources.slice(0, 3).every((s) => /code\.claude\.com|docs\.anthropic\.com|anthropic\.com/.test(s.url)), 'primary sources first');
});
