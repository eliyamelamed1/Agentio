'use strict';
// Cards: one task = one file in the project's backlog folder. The factory CLI creates, lists, shows, sets (validated) and checks them.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, fcli, factoryProject, card, meta } = H;

test('The factory is off unless agentio.config.json enables it: new, list and start refuse and point to plain /flow', () => {
  const d = H.gitInit(H.project());
  for (const args of [['new', 'x'], ['list'], ['start', '1']]) {
    const r = fcli(d, args); assert.equal(r.code, 1, args.join(' '));
    assert.match(r.err, /^\[factory\] The factory is off for this project: set "factory": \{ "enabled": true \} in agentio\.config\.json\. Plain \/flow works without it\./m);
  }
  assert.equal(fs.existsSync(d + '/backlog'), false, 'no folder made');
});

test('new: an intake card with the next id from the empty template, in backlog/ (or factory.cardsDir)', () => {
  const d = factoryProject();
  const a = fcli(d, ['new', 'Lock an account after failed logins']); assert.equal(a.code, 0, a.err);
  assert.match(a.out, /^Card 0001 created: backlog\/0001-lock-an-account-after-failed-logins\.md \(status intake\)\./m);
  const f = d + '/backlog/0001-lock-an-account-after-failed-logins.md'; const m = meta(f);
  assert.deepEqual([m.id, m.title, m.status, m.tier, m.kind, m.size, m.tracker], ['0001', 'Lock an account after failed logins', 'intake', '', '', '', '']);
  assert.match(m.created, /^\d{4}-\d{2}-\d{2}$/); assert.equal(m.updated, m.created);
  const text = fs.readFileSync(f, 'utf8');
  for (const s of ['Problem', 'Acceptance', 'Not doing', 'What else can break', 'Open questions']) assert.match(text, new RegExp('^## ' + s + '$', 'm'), s);
  assert.match(fcli(d, ['new', 'Second']).out, /^Card 0002 created: backlog\/0002-second\.md/m);
  const e = factoryProject({ cardsDir: 'work/cards' }); assert.match(fcli(e, ['new', 'x y']).out, /created: work\/cards\/0001-x-y\.md/);
  for (const bad of ['../out', '/abs', '.flow/cards']) { const p = factoryProject({ cardsDir: bad }); assert.match(fcli(p, ['new', 'x']).err, /factory\.cardsDir must be a folder inside the project/, bad); }
});

test('The card template ships empty: placeholders and comments only, no task content', () => {
  const t = fs.readFileSync(path.join(H.FACTORY, 'templates', 'card.md'), 'utf8');
  const body = t.split(/^---$/m).slice(2).join('---');
  const lines = body.split('\n').filter((l) => l.trim() && !/^#|^<!--.*-->$/.test(l.trim()));
  assert.deepEqual(lines, [], 'only headings and comments: ' + lines.join(' | '));
  assert.match(t, /^id: \{\{id\}\}$/m); assert.match(t, /^title: \{\{title\}\}$/m); assert.match(t, /^status: intake$/m); assert.match(t, /^tier:$/m);
});

test('list and show: one line per card; show gives the card and the model its kind or size picks (modelFor)', () => {
  const d = factoryProject(); card(d, 'Lock accounts', { tier: 'medium', kind: 'bug' }); fcli(d, ['new', 'Second']);
  assert.deepEqual(fcli(d, ['list']).out.trim().split('\n'), ['0001 · intake · medium · Lock accounts', '0002 · intake · (no tier) · Second']);
  const s = fcli(d, ['show', '1']); assert.equal(s.code, 0, s.err);
  assert.match(s.out, /^## Acceptance$/m); assert.match(s.out, /^Model: Opus · high \(from its kind\)$/m);
  assert.match(fcli(d, ['show', '0002']).out, /^Model: Sonnet · high \(the default\)$/m);
  assert.match(fcli(d, ['show', '9']).err, /^\[factory\] No card 9\. Cards: 0001, 0002\.$/m);
});

test('set: each field is validated; the card keeps its body and updated moves', () => {
  const d = factoryProject(); fcli(d, ['new', 'A task']); const f = d + '/backlog/0001-a-task.md'; const before = fs.readFileSync(f, 'utf8');
  const bad = [[['set', '1', 'tier', 'urgent'], /tier must be one of: low, medium, high/], [['set', '1', 'status', 'finished'], /status must be one of: intake, ready, dropped \(building, gate-b and done are set by the engine\)\./],
    [['set', '1', 'kind', 'party'], /kind must be one of: .*feature.*bug/], [['set', '1', 'status', 'dropped'], /give the reason: set 0001 status dropped "<reason>"/], [['set', '1', 'size', 'XXL'], /size must be one of: XS, S, M, L, XL/], [['set', '1', 'colour', 'red'], /field must be one of: title, status, tier, kind, size, tracker/],
    [['set', '1', 'status', 'ready'], /Card 0001 cannot be ready:/]];
  for (const [args, re] of bad) { const r = fcli(d, args); assert.equal(r.code, 1, args.join(' ')); assert.match(r.err, re, args.join(' ')); }
  assert.equal(fs.readFileSync(f, 'utf8'), before, 'a refused set changes nothing');
  assert.match(fcli(d, ['set', '1', 'tier', 'high']).out, /^Card 0001: tier = high\.$/m);
  assert.equal(meta(f).tier, 'high'); assert.equal(fs.readFileSync(f, 'utf8').split('---').slice(2).join('---'), before.split('---').slice(2).join('---'), 'body kept');
});

test('check: required sections filled, a tier, testable acceptance, and no open question once ready', () => {
  const d = factoryProject(); fcli(d, ['new', 'A task']);
  const r = fcli(d, ['check', '1']); assert.equal(r.code, 1);
  for (const re of [/- Problem is empty/, /- Acceptance is empty/, /- Not doing is empty/, /- What else can break is empty/, /- No risk tier: set it with .* set 0001 tier <low\|medium\|high>/]) assert.match(r.err, re);
  const f = d + '/backlog/0001-a-task.md';
  H.fill(f, { Acceptance: '- It works well\n- Given a user, when they log in, then they see the home page\n- Page loads → measured under 2 s' });
  fcli(d, ['set', '1', 'tier', 'low']);
  const v = fcli(d, ['check', '1']); assert.equal(v.code, 1);
  assert.match(v.err, /- Acceptance line 1 is not testable \("It works well"\): write "Given …, when …, then …" or "<check> → <how it is proven>"/);
  assert.doesNotMatch(v.err, /line 2|line 3/);
  H.fill(f, { Acceptance: '- Given a user, when they log in, then it looks good' });
  assert.match(fcli(d, ['check', '1']).err, /Acceptance line 1 is not testable .*"looks good" is not a check/);
  H.fill(f, { 'Open questions': '- Which page after login?' });
  assert.match(fcli(d, ['check', '1']).err, /- Open questions: 1 still open \(Which page after login\?\)\. Ask them in a question round first\./);
  H.fill(f, {}); const ok = fcli(d, ['check', '1']); assert.equal(ok.code, 0, ok.err); assert.match(ok.out, /^Card 0001 is ready to build\.$/m);
  assert.equal(fcli(d, ['set', '1', 'status', 'ready']).code, 0);
});

// ---- card status is the engine's ----
const L = H.L;
test('set may set only intake, ready (the check passes) and dropped (with a reason); building, gate-b and done are the engine\'s', () => {
  const d = factoryProject(); const c = card(d, 'A task', { tier: 'low' });
  for (const st of ['building', 'gate-b', 'done']) {
    const r = fcli(d, ['set', c.id, 'status', st]); assert.equal(r.code, 1, st);
    assert.match(r.err, new RegExp('^\\[factory\\] status ' + st + ' is set by the engine on the user\'s approvals \\(plan ok: building; explain page: gate-b; explain ok: done\\)\\. set may set: intake, ready, dropped\\.$', 'm'));
    assert.equal(meta(c.file).status, 'intake', st + ' not set');
  }
  assert.equal(fcli(d, ['set', c.id, 'status', 'ready']).code, 0); assert.equal(meta(c.file).status, 'ready');
  const dr = fcli(d, ['set', c.id, 'status', 'dropped', 'not needed any more']); assert.equal(dr.code, 0, dr.err);
  assert.match(dr.out, /^Card 0001: status = dropped \(not needed any more\)\.$/m); assert.equal(meta(c.file).dropReason, 'not needed any more');
});

test('While a flow is open for a card, set status is refused: close or reset the flow first', () => {
  const d = factoryProject(); const c = card(d, 'A task', { tier: 'low' }); assert.equal(fcli(d, ['start', c.id]).code, 0);
  for (const args of [['dropped', 'gave up'], ['intake'], ['ready']]) {
    const r = fcli(d, ['set', c.id, 'status'].concat(args)); assert.equal(r.code, 1, args[0]);
    assert.match(r.err, /a flow is open for card 0001 \(phase questions\): the engine sets its status\. Close the flow first \(the user: \/flow stop\) or reset it \(\/flow reset\), then set the status\./);
  }
});

test('A hand edit of the card file that claims a later status is put back on the next command, with one line', () => {
  const d = factoryProject(); const c = card(d, 'A task', { tier: 'low' }); assert.equal(fcli(d, ['set', c.id, 'status', 'ready']).code, 0);
  fs.writeFileSync(c.file, fs.readFileSync(c.file, 'utf8').replace(/^status: ready$/m, 'status: done'));
  const r = fcli(d, ['list']); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^\[factory\] Card 0001 said status done, which only the engine sets on the user's approvals: put back to ready\.$/m);
  assert.equal(meta(c.file).status, 'ready'); assert.doesNotMatch(fcli(d, ['list']).out, /put back/, 'said once');
  // In a flow, the engine's next also puts it back.
  assert.equal(fcli(d, ['start', c.id]).code, 0); H.interview(d); fs.writeFileSync(c.file, fs.readFileSync(c.file, 'utf8').replace(/^status: \S+$/m, 'status: gate-b'));
  assert.match(H.cli(d, 'next').out + H.cli(d, 'status').out, /Card 0001 said status gate-b/);
});

test('Once the plan is approved the state\'s tier is the truth: a card that says another is rewritten', () => {
  const d = factoryProject(); const c = card(d, 'Tiered', { tier: 'medium' }); assert.equal(fcli(d, ['start', c.id]).code, 0);
  H.setState(d, { approvals: { plan: true, explain: false }, phase: 'tests' }); assert.equal(fcli(d, ['set', c.id, 'tier', 'low']).code, 0);
  const r = fcli(d, ['list']); assert.match(r.out, /^\[factory\] Card 0001 said tier low; the approved plan holds medium: rewritten\.$/m); assert.equal(meta(c.file).tier, 'medium');
});

test('The kind list names each kind once (research was listed twice)', () => {
  const d = factoryProject(); fcli(d, ['new', 'A task']);
  const kinds = /kind must be one of: (.*)$/m.exec(fcli(d, ['set', '1', 'kind', 'party']).err)[1].split(', ');
  assert.deepEqual(kinds, Array.from(new Set(kinds))); assert.ok(kinds.includes('research'));
});

test('One slug for the kit: card file names use the decision records\' slug', () => {
  const C = require(path.join(H.FACTORY, 'cards.js')); const D = require(path.join(H.ROOT, 'src', 'workflow', 'hooks', 'flow-decisions.js'));
  assert.equal(C.slug('Lock Accounts — after 5 failed logins!'), D.slug('Lock Accounts — after 5 failed logins!', 50, 'task'));
  assert.equal(C.slug('***'), 'task'); assert.equal(C.slug('x'.repeat(80)).length, 50);
  assert.doesNotMatch(fs.readFileSync(path.join(H.FACTORY, 'cards.js'), 'utf8'), /normalize\('NFKD'\)/, 'no second slug');
});
