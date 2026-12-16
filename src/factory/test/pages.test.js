'use strict';
// The two stops the factory changes: the questions page (an intake round: the understanding score, what is decided) and the explain
// page (Gate B: each acceptance line proven or not, the approvals' receipts, what was not verified, the decision kept). No third page.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, cp, cli, say, state, setState, fcli, factoryProject, card } = H;
const BUILD = path.join(H.ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const FX = path.join(H.ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(FX, n + '.json'), 'utf8'));
const B = require(BUILD);
/** Builds a page in project d (its .flow/<kind>.json is data); returns { code, err, html }. */
function build(d, kind, data) {
  fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/' + kind + '.json', JSON.stringify(data));
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [BUILD, kind], { cwd: d, encoding: 'utf8', env });
  return { code: r.status, err: r.stderr, html: r.status === 0 ? fs.readFileSync(d + '/.flow/' + kind + '.html', 'utf8') : '' };
}
const UND = { score: 64, bar: 90, unknown: ['Which page opens after login', 'Who may unlock an account'] };

test('The question round page shows the understanding score', () => {
  const q = Object.assign(fx('questions'), { understanding: UND, decided: ['Count per account, not per address (2026-01-01-lock-scope)'] });
  const r = build(H.tmp('qpage-'), 'questions', q); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /Understanding 64% · bar 90%/); assert.match(r.html, /Still unknown: Which page opens after login · Who may unlock an account/);
  assert.match(r.html, /Already decided: 1 — not asked again/); assert.match(r.html, /Count per account, not per address/);
  assert.match(r.html, /Nothing is picked for you\. My pick is a suggestion; write your own answer in a note\./);
  const bad = B.validate('questions', Object.assign(fx('questions'), { understanding: { score: 101, unknown: ['a', 'b', 'c', 'd', 'e', 'f'] }, decided: ['x'.repeat(141)] }));
  for (const re of [/understanding\.score must be a whole number from 0 to 100/, /understanding\.unknown has 6 lines, limit 5/, /decided has a line over 140 characters/]) assert.ok(bad.some((p) => re.test(p)), re + ' in ' + bad.join(' | '));
  assert.deepEqual(B.validate('questions', fx('questions')), [], 'a plain flow needs neither');
});

test('In a factory flow the questions page must carry the score (the intake round)', () => {
  const d = factoryProject(); const c = card(d, 'Scored'); fcli(d, ['start', c.id]);
  const r = build(d, 'questions', fx('questions')); assert.equal(r.code, 1);
  assert.match(r.err, /understanding is missing: a card's question round shows the understanding score/);
  assert.equal(build(d, 'questions', Object.assign(fx('questions'), { understanding: UND })).code, 0);
});

/** A factory flow at explain: card with two acceptance lines approved at Gate A, receipts from the user's answers and ok. */
function explainReady() {
  const d = factoryProject(); const c = card(d, 'Lock accounts', { tier: 'medium' }); fcli(d, ['start', c.id]);
  setState(d, { asked: true, answered: false }); say(d, 'Limit: 5 tries · Message: minutes left'); cli(d, 'next');
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(H.TASKS));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: H.TASKS.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  fs.writeFileSync(d + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + H.L.planHash(d) + '"></head></html>');
  H.agentWrite(d, '.flow/PLAN-CRITIC.md', H.sig('definition-checker', 'plan', H.L.planHash(d)) + '- ok\n', 'definition-checker-1');
  assert.match(say(d, 'ok').out, /Approved by the user's message: the plan/);
  setState(d, { phase: 'explain' }); cli(d, 'decision', '--none', 'nothing new was decided');
  return { d, c };
}
const ACC = [{ item: 'Given 5 failed logins in 15 minutes, when the user tries again, then the login is refused with the minutes left.', proven: true, how: 'login.lock.test.js: 6 pass' },
  { item: 'Lock check → unit test login.lock.test.js passes', proven: false, how: 'Not run on the real database' }];

test('The explain page shows each acceptance line proven or not, the receipts of this flow\'s approvals, what was not verified, and the decision', () => {
  const { d } = explainReady();
  const r = build(d, 'explain', Object.assign(fx('explain'), { acceptance: ACC, notVerified: ['The full end-to-end suite'] })); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /RECORD/); assert.match(r.html, /Acceptance: 1 of 2 proven/);
  assert.match(r.html, /login\.lock\.test\.js: 6 pass/); assert.match(r.html, /Not run on the real database/);
  assert.match(r.html, /the answers to the questions page of project /); assert.match(r.html, /Limit: 5 tries · Message: minutes left/);
  assert.match(r.html, /the plan of project [^"]*","ok"/, 'what, and the prompt text, of each receipt');
  assert.match(r.html, /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/, 'when');
  assert.match(r.html, /The full end-to-end suite/); assert.match(r.html, /No decision recorded: nothing new was decided/);
});

test('A factory explain page that leaves out an approved acceptance line is not built', () => {
  const { d } = explainReady();
  const r = build(d, 'explain', Object.assign(fx('explain'), { acceptance: [ACC[0]] })); assert.equal(r.code, 1);
  assert.match(r.err, /acceptance: the card's line "Lock check → unit test login\.lock\.test\.js passes" is missing: mark every line approved at the plan stop proven or not, with how/);
  const bare = fx('explain'); delete bare.acceptance; const none = build(d, 'explain', bare); assert.equal(none.code, 1); assert.match(none.err, /acceptance is missing/);
});

test('Without a flow (a chat, a fixture) the explain page still builds, with its record', () => {
  const r = build(H.tmp('xpage-'), 'explain', fx('explain')); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /RECORD/);
});

test('Every file under factory/ is listed in the contents table of factory/README.md (nothing ships undocumented)', () => {
  const X = require(path.join(H.FACTORY, 'contents.js'));
  const files = X.files(); assert.ok(files.length >= 12, files.join());
  const readme = fs.readFileSync(path.join(H.FACTORY, 'README.md'), 'utf8');
  for (const f of files) assert.match(readme, new RegExp('^\\| `' + f.replace(/[.]/g, '\\.') + '` \\|', 'm'), f);
  assert.equal(X.current(), true, 'run: node src/factory/contents.js --write');
  assert.deepEqual(X.undocumented(), []);
});

// ---- a long unbroken word (a path, a URL) never widens a page at 390 px ----
const WORD = 'w'.repeat(300);
/** The fixture with every free-text string set to the longest unbroken word its limit allows (up to 300 characters); a string that
 *  cannot be a word (an id, a key, a must-match line) keeps its value. Returns { data, put } (put: how many were set). */
function longWords(kind) {
  const data = fx(kind); const ok = () => B.validate(kind, data).length === 0; let put = 0;
  const visit = (o) => { for (const k of Object.keys(o)) {
    if (typeof o[k] === 'string') { const was = o[k]; let lo = 0, hi = WORD.length; while (lo < hi) { const m = Math.ceil((lo + hi) / 2); o[k] = WORD.slice(0, m); if (ok()) lo = m; else hi = m - 1; } o[k] = lo >= 20 ? WORD.slice(0, lo) : was; if (lo >= 20) put += 1; }
    else if (o[k] && typeof o[k] === 'object') visit(o[k]);
  } };
  if (kind === 'explain') Object.assign(data, { notVerified: ['x'], acceptance: [{ item: 'x', proven: false, how: 'x' }] });
  if (kind === 'questions') data.understanding = { score: 50, bar: 90, unknown: ['x'] };
  visit(data); return { data, put };
}
test('Pages at 390 px: a 300-character unbroken word in every free-text field wraps (overflow-wrap:anywhere on the page and the Record and answer lines)', () => {
  for (const kind of ['questions', 'plan', 'explain']) {
    const { data, put } = longWords(kind); assert.ok(put >= 8, kind + ': ' + put + ' fields set');
    const r = build(H.tmp('longword-'), kind, data); assert.equal(r.code, 0, kind + ': ' + r.err); assert.match(r.html, /w{60}/, kind);
    assert.match(r.html, /body\{[^}]*overflow-wrap:anywhere/, kind + ': the whole page wraps a long word');
  }
  const tpl = fs.readFileSync(path.join(H.ROOT, 'src', 'workflow', 'skills', 'flow', 'page-template.html'), 'utf8');
  const rule = /\n([^\n{]*)\{overflow-wrap:anywhere;min-width:0\}/.exec(tpl); assert.ok(rule, 'the explicit rule');
  for (const sel of ['.u-veto li', '.panel.w li', '.out code', '#ans', '.ansbar', '.note']) assert.ok(rule[1].split(',').includes(sel), sel + ' (the "Not verified" list, the answer line and its note)');
});

test('In a chat (no flow state) the explain page has no approvals block; acceptance and "not verified" stay', () => {
  const r = build(H.tmp('chatx-'), 'explain', Object.assign(fx('explain'), { acceptance: ACC, notVerified: ['The real database'] })); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /"rc":null/); assert.doesNotMatch(r.html, /No approvals recorded here/);
  assert.match(r.html, /it\.rc===null\?''/, 'the template leaves the block out'); assert.match(r.html, /Acceptance: 1 of 2 proven/); assert.match(r.html, /The real database/);
});
