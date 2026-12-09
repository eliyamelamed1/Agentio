'use strict';
// A card runs through the flow's three stops: questions (the intake rounds), plan (Gate A), explain (Gate B). The card's status follows
// the stops, its risk tier names the review lenses (one record and one agent each), and no tier skips the user's check of the result.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, fcli, factoryProject, card, meta, cli, say, state, setState, L } = H;

/** Starts card c of project d and walks to the plan stop: the interview answered, plan built, critic signed. */
function toPlan(d, c) {
  const s = fcli(d, ['start', c.id]); assert.equal(s.code, 0, s.err + s.out);
  H.interview(d); const n = cli(d, 'next'); assert.equal(n.code, 0, n.err);
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(H.TASKS));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: H.TASKS.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  fs.writeFileSync(d + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + L.planHash(d) + '"></head></html>');
  assert.equal(H.agentWrite(d, '.flow/PLAN-CRITIC.md', H.sig('definition-checker', 'plan', L.planHash(d)) + '- no finding\n', 'definition-checker-1').code, 0);
}

test('A card with no risk tier is refused at intake', () => {
  const d = factoryProject(); const c = card(d, 'No tier yet', { tier: null });
  const r = fcli(d, ['start', c.id]); assert.equal(r.code, 1);
  assert.match(r.err, /^\[factory\] A card with no risk tier is refused at intake\. Set it: node ".*cli\.js" set 0001 tier <low\|medium\|high> \(risk-tiers\.md says which\)\.$/m);
  const direct = cli(d, 'start', 'feature', 'x', '--card', '1'); assert.equal(direct.code, 1); assert.match(direct.err, /A card with no risk tier is refused at intake/);
  assert.equal(L.readState(d), null, 'no flow opened');
});

test('start: the flow type comes from the card kind; the card and its tier are kept in the flow state, out of the repo', () => {
  const d = factoryProject(); const c = card(d, 'Fix the lock', { tier: 'medium', kind: 'bug' });
  const r = fcli(d, ['start', c.id]); assert.equal(r.code, 0, r.err); assert.match(r.out, /Flow opened\. Type: bug\./);
  const s = state(d); assert.equal(s.type, 'bug'); assert.equal(s.task, 'Fix the lock');
  assert.deepEqual([s.card.id, s.card.tier, s.card.file], ['0001', 'medium', 'backlog/0001-fix-the-lock.md']);
  assert.equal(meta(c.file).status, 'intake', 'a bug starts with the interview too: the card stays in intake until it is answered');
  assert.match(fcli(d, ['start', c.id]).err, /a flow is already open/);
});

test('The questions stop is the intake round: leaving it needs a card with no open question; the card is then ready', () => {
  const d = factoryProject(); const c = card(d, 'A task', { body: { 'Open questions': '- Which page after login?' } });
  assert.equal(fcli(d, ['start', c.id]).code, 0); assert.equal(meta(c.file).status, 'intake');
  H.interview(d); const r = cli(d, 'next'); assert.equal(r.code, 1);
  assert.match(r.err, /^\[flow-state\] Cannot leave "questions": card 0001 is not ready to plan: Open questions: 1 still open \(Which page after login\?\)\. Ask them in a question round first\./m);
  H.fill(c.file, {}); // the answers went into the card (its folder is the factory's: editable in every phase)
  assert.equal(cli(d, 'next').code, 0); assert.equal(meta(c.file).status, 'ready'); assert.equal(state(d).phase, 'plan');
});

test('Gate A shows the plan page; Gate B shows the explain page', () => {
  const d = factoryProject(); fs.writeFileSync(d + '/green', ''); const c = card(d, 'Lock accounts', { tier: 'low' }); toPlan(d, c);
  assert.match(say(d, 'what now?').out, /^NEED YOU: approve the plan page \(\.flow\/plan\.html\)\./m);
  assert.match(say(d, 'ok').out, /Approved by the user's message: the plan of project /);
  assert.equal(meta(c.file).status, 'building');
  assert.deepEqual(state(d).card.acceptance, ['Given 5 failed logins in 15 minutes, when the user tries again, then the login is refused with the minutes left.', 'Lock check → unit test login.lock.test.js passes'], 'acceptance as approved, kept out of the repo');
  setState(d, { phase: 'retro' }); fs.writeFileSync(d + '/.flow/RETRO.md', '- a lesson\n');
  assert.match(cli(d, 'next').err, /Cannot leave "retro": no decision record yet\. Write \.flow\/decision\.json and run: .*flow-state\.js" decision, or: .*decision --none "<reason>"/);
  assert.equal(cli(d, 'decision', '--none', 'only a bug fix, nothing to decide').code, 0); assert.equal(cli(d, 'pace', '--none', 'not under test').code, 0);
  { const v = cli(d, 'verify'); assert.equal(v.code, 0, 'a full run after the flow\'s records: ' + v.err); }
  assert.equal(cli(d, 'next').code, 0); assert.equal(meta(c.file).status, 'gate-b');
  fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  assert.match(say(d, 'what now?').out, /^NEED YOU: check the explain page \(\.flow\/explain\.html\)/m);
  assert.match(cli(d, 'next').err, /waits for the user/, 'the lowest tier waits too: there is no auto-pass');
  assert.match(say(d, 'ok').out, /Approved by the user's message: the result \(explain page\)/);
  assert.equal(meta(c.file).status, 'done'); assert.equal(state(d).active, false);
});

// ---- tier reviews: one record per lens, one reviewer per record, a different agent per lens ----
const BODY = 'RESULT: PASS\n## Fix\nno findings\n## Skipped\n';
const LENS_FILE = { code: '.flow/REVIEW.md', security: '.flow/REVIEW-security.md', second: '.flow/REVIEW-second.md', page: '.flow/REVIEW-page.md' };
/** A card flow of tier t at review, verified green. */
function atReview(tier, planExtra) {
  const d = factoryProject(); const c = card(d, 'Tiered', { tier }); assert.equal(fcli(d, ['start', c.id]).code, 0);
  if (planExtra) fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify(Object.assign({ title: 'x', tasks: [] }, planExtra)));
  setState(d, { phase: 'review', tasks: H.TASKS.map((t) => Object.assign({ redSeen: true }, t)), current: 'T1' });
  fs.writeFileSync(d + '/green', ''); assert.equal(cli(d, 'verify').code, 0); return d;
}
/** Lens record text: one header, the lens line, the body. */
const lensText = (d, lens, opts) => { const o = opts || {}; const cls = o.cls || (lens === 'page' ? 'page' : 'code'); return H.sig(o.role || (lens === 'page' ? 'user-advocate' : 'codebase-owner'), cls, H.hashOf(d, cls)) + (o.noLens ? '' : 'Lens: ' + (o.named || lens) + '\n') + (o.body || BODY); };
const sign = (d, lens, agent, opts) => { const r = H.agentWrite(d, LENS_FILE[lens], lensText(d, lens, opts), agent); assert.equal(r.code, 0, lens + ': ' + r.err); };

test('Tier lenses: low needs the code lens, medium code + security, high code + security + second; each its own record by a different agent', () => {
  for (const [tier, lenses] of [['low', ['code']], ['medium', ['code', 'security']], ['high', ['code', 'security', 'second']]]) {
    const d = atReview(tier);
    lenses.forEach((lens, k) => {
      sign(d, lens, 'reviewer-' + lens + '-1'); const r = cli(d, 'next');
      if (k < lenses.length - 1) {
        assert.equal(r.code, 1, tier + ' after ' + lens);
        assert.match(r.err, new RegExp('tier ' + tier + ' needs the review lenses ' + lenses.join(', ') + ', each its own record by a different agent\\.'));
        for (const miss of lenses.slice(k + 1)) assert.match(r.err, new RegExp(LENS_FILE[miss].replace(/\./g, '\\.') + ' \\(' + miss + ' lens\\) is missing: spawn a fresh codebase-owner with the ' + miss + ' lens of review\\.md'), tier + ' names ' + miss);
      } else { assert.equal(r.code, 0, tier + ': ' + r.err); assert.equal(state(d).phase, 'retro'); }
    });
  }
});

test('Tier high: one agent signing all three lens records is refused, naming the rule; three different reviewer agents pass', () => {
  const d = atReview('high');
  for (const lens of ['code', 'security', 'second']) sign(d, lens, 'codebase-owner-1');
  const r = cli(d, 'next'); assert.equal(r.code, 1);
  assert.match(r.err, /Rule "different lens, different agent" \(factory\/risk-tiers\.md\): agent codebase-owner-1 signed both the code and the security lens\. Spawn a different fresh agent for the security lens; it writes \.flow\/REVIEW-security\.md again\./);
  assert.match(r.err, /agent codebase-owner-1 signed both the security and the second lens/);
  sign(d, 'security', 'codebase-owner-2'); assert.match(cli(d, 'next').err, /signed both the code and the second lens/);
  sign(d, 'second', 'codebase-owner-3'); const ok = cli(d, 'next'); assert.equal(ok.code, 0, ok.err); assert.equal(state(d).phase, 'retro');
});

test('The builder signing any lens record is refused by the independence rule', () => {
  const d = atReview('medium');
  H.L.guard('independence').record([{ dir: d, rel: 'src/login.js' }], { tool_name: 'Write', agent_id: 'builder-1', tool_input: { content: 'x' } });
  sign(d, 'code', 'codebase-owner-1'); sign(d, 'security', 'builder-1');
  const r = cli(d, 'next'); assert.equal(r.code, 1);
  assert.match(r.err, /\.flow\/REVIEW-security\.md \(security lens\) is refused: Rule "who wrote it does not review it" \(team\/INDEPENDENCE\.md\): agent builder-1 wrote both the code and \.flow\/REVIEW-security\.md\./);
});

test('Only the agent behind a record\'s final content counts: a draft another agent fully replaced counts for no one', () => {
  const d = atReview('high');
  sign(d, 'code', 'codebase-owner-1');
  sign(d, 'security', 'codebase-owner-9'); // a draft
  sign(d, 'security', 'codebase-owner-2'); // replaced by the final writer
  sign(d, 'second', 'codebase-owner-9'); // the draft's author signs another lens: allowed, its draft is gone
  const ok = cli(d, 'next'); assert.equal(ok.code, 0, ok.err);
  const e = atReview('high');
  sign(e, 'code', 'codebase-owner-1'); sign(e, 'security', 'codebase-owner-9'); sign(e, 'security', 'codebase-owner-2'); sign(e, 'second', 'codebase-owner-2');
  assert.match(cli(e, 'next').err, /agent codebase-owner-2 signed both the security and the second lens/, 'the final writer is counted');
});

test('A lens record has one reviewer, names its lens under the header, holds a finding or "no findings", and a RESULT line', () => {
  const d = atReview('medium'); sign(d, 'code', 'codebase-owner-1');
  const two = H.sig('codebase-owner', 'code', H.hashOf(d, 'code')).repeat(2) + 'Lens: security\n' + BODY;
  H.agentWrite(d, LENS_FILE.security, two, 'codebase-owner-2');
  assert.match(cli(d, 'next').err, /\.flow\/REVIEW-security\.md \(security lens\) is refused: it is signed by 2 reviewers; a lens record is signed by ONE reviewer/);
  sign(d, 'security', 'codebase-owner-2', { named: 'code' }); assert.match(cli(d, 'next').err, /the line right under the header must be "Lens: security" \(it says "code"\)/);
  sign(d, 'security', 'codebase-owner-2', { body: 'RESULT: PASS\n## Fix\n## Skipped\n' }); assert.match(cli(d, 'next').err, /it has no finding line \("- \.\.\."\) and no line "no findings"/);
  sign(d, 'security', 'codebase-owner-2', { body: '- a finding\n' }); assert.match(cli(d, 'next').err, /needs one line that is exactly "RESULT: PASS" or "RESULT: FAIL"/);
  sign(d, 'security', 'codebase-owner-2'); assert.equal(cli(d, 'next').code, 0);
});

test('A security lens that says FAIL sends the flow back to build and keeps its record as REVIEW-security-1.md', () => {
  const d = atReview('medium'); sign(d, 'code', 'codebase-owner-1');
  sign(d, 'security', 'codebase-owner-2', { body: 'RESULT: FAIL\n## Fix\n- src/login.js:1 — no input check — validate it\n## Skipped\n' });
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.match(r.out, /Review failed\. Back to build, round 1 of 4\. .*lens records REVIEW-<lens>-1\.md/);
  assert.ok(fs.existsSync(d + '/.flow/REVIEW-security-1.md')); assert.ok(fs.existsSync(d + '/.flow/REVIEW-1.md')); assert.equal(fs.existsSync(d + '/.flow/REVIEW-security.md'), false);
});

test('The plan may add the page lens: then .flow/REVIEW-page.md, signed by user-advocate for the page, is required too', () => {
  const d = atReview('low', { lenses: ['page'] }); sign(d, 'code', 'codebase-owner-1');
  assert.match(cli(d, 'next').err, /tier low needs the review lenses code, page, .*\.flow\/REVIEW-page\.md \(page lens\) is missing: spawn a fresh user-advocate/);
  sign(d, 'page', 'user-advocate-1', { role: 'codebase-owner' }); assert.match(cli(d, 'next').err, /role codebase-owner does not review the page/);
  sign(d, 'page', 'user-advocate-1'); const ok = cli(d, 'next'); assert.equal(ok.code, 0, ok.err);
});

// ---- no auto-pass: the result is always shown to the user ----
const AUTO = /^\[factory\] autoPassLowestTier is not supported: the result is always shown to the user\.$/m;
/** A low-tier card at the explain stop, everything the agent can do already done, with autoPassLowestTier set true in the config. */
function atExplainAuto(cfg) {
  const d = factoryProject(Object.assign({ autoPassLowestTier: true }, cfg || {})); const c = card(d, 'Docs fix', { tier: 'low' });
  const s = fcli(d, ['start', c.id]); assert.equal(s.code, 0, s.err); assert.match(s.out, AUTO, 'one warning line at start');
  setState(d, { phase: 'explain' }); fs.writeFileSync(d + '/.flow/explain.html', '<html>'); assert.equal(cli(d, 'decision', '--none', 'docs only').code, 0);
  return { d, c };
}
test('autoPassLowestTier set true (by any means) is ignored with one warning: the explain stop still waits for the user\'s ok', () => {
  const { d, c } = atExplainAuto();
  assert.match(fcli(d, ['list']).err, AUTO); assert.equal(fcli(d, ['list']).err.split('\n').filter((l) => /autoPassLowestTier/.test(l)).length, 1, 'one line');
  const r = cli(d, 'next'); assert.equal(r.code, 1); assert.match(r.err, /Cannot leave "explain": the explain page is built\. The flow now waits for the user \(\/flow ok\)\. Do not continue\./);
  assert.match(say(d, 'status?').out, /^NEED YOU: check the explain page \(\.flow\/explain\.html\)/m);
  assert.equal(state(d).active, true); assert.notEqual(meta(c.file).status, 'done');
  // An agent may now write the key: there is nothing left for it to switch on.
  const off = factoryProject(); const cfg = JSON.parse(fs.readFileSync(off + '/agentio.config.json', 'utf8')); cfg.factory.autoPassLowestTier = true;
  assert.equal(H.pre(off, 'Write', { file_path: off + '/agentio.config.json', content: JSON.stringify(cfg) }).code, 0);
  assert.match(say(d, 'ok').out, /Approved by the user's message: the result \(explain page\)/);
  const st = state(d); assert.equal(st.active, false); assert.equal(st.approvals.explain, true);
  assert.equal(st.receipts.explain.prompt, 'ok', 'closing kept the user\'s approval receipt in the state'); assert.equal(meta(c.file).status, 'done');
});

test('No state command closes a flow at explain: every verb leaves it open without the user\'s approval receipt (factory on and off)', () => {
  const plain = H.gitInit(H.project()); cli(plain, 'start', 'feature', 'x'); setState(plain, { phase: 'explain' }); fs.writeFileSync(plain + '/.flow/explain.html', '<html>'); cli(plain, 'decision', '--none', 'x');
  for (const d of [atExplainAuto().d, plain]) {
    for (const args of [['next'], ['asked'], ['task', 'T1'], ['red'], ['verify'], ['decision'], ['decision', '--none', 'again'], ['status'], ['hash'], ['plan-diff'], ['need', 'x'], ['start', 'feature', 'y'], ['next']]) {
      cli(d, ...args); const s = state(d);
      assert.equal(s.active, true, args.join(' ')); assert.equal(s.done, undefined, args.join(' ')); assert.notEqual(s.approvals.explain, true, args.join(' '));
    }
  }
});

test('The engine\'s invariant: a state that closes as done without the explain approval receipt is never written', () => {
  const d = H.gitInit(H.project()); cli(d, 'start', 'feature', 'x');
  const s = state(d); const close = (patch) => () => L.writeState(d, Object.assign({}, s, { active: false, done: new Date().toISOString() }, patch));
  assert.throws(close({ approvals: { plan: true, explain: 'auto' } }), /^Error: Rule "the result is always shown to the user" \(docs\/decisions\/0011\): a flow closes only with the user's approval of the explain page and its receipt\. Nothing was closed\.$/);
  assert.throws(close({ approvals: { plan: true, explain: true } }), /a flow closes only with the user's approval of the explain page and its receipt/, 'approved but no receipt');
  assert.equal(state(d).active, true, 'nothing was written');
  close({ approvals: { plan: true, explain: true }, receipts: { explain: { at: new Date().toISOString(), prompt: 'ok', session: 's1' } } })();
  assert.equal(state(d).active, false);
});

test('With the factory off, a flow has no card and runs exactly as before', () => {
  const d = H.gitInit(H.project()); assert.equal(cli(d, 'start', 'feature', 'x').code, 0);
  assert.equal(state(d).card, undefined); fs.writeFileSync(d + '/.flow/questions.html', '<html>'); cli(d, 'asked'); say(d, 'Read-back: right');
  assert.equal(cli(d, 'next').code, 0, 'questions → plan with no card check');
  const e = H.gitInit(H.project()); const s = cli(e, 'start', 'feature', 'x', '--card', '1');
  assert.equal(s.code, 1); assert.match(s.err, /The factory is off for this project/); assert.equal(L.readState(e), null);
});

test('Tier high: the main agent signing a lens record is refused, even when a builder sub-agent wrote the code and two reviewers signed the others', () => {
  const d = atReview('high');
  H.L.guard('independence').record([{ dir: d, rel: 'src/login.js' }], { tool_name: 'Write', agent_id: 'builder-1', tool_input: { content: 'x' } });
  sign(d, 'code', 'reviewer-code-1'); sign(d, 'security', 'reviewer-security-1'); sign(d, 'second', null);
  const r = cli(d, 'next'); assert.equal(r.code, 1);
  assert.match(r.err, /REVIEW-second\.md \(second lens\) is refused: .*the main agent runs the flow, so it cannot be the reviewer: spawn a reviewer agent/);
  sign(d, 'second', 'reviewer-second-1'); const ok = cli(d, 'next'); assert.equal(ok.code, 0, ok.err);
});

test('autoPassLowestTier warning: once per command (start printed it twice), and never from the prompt hook', () => {
  const d = factoryProject({ autoPassLowestTier: true }); const c = card(d, 'Docs fix', { tier: 'low' });
  const count = (r) => (r.out + r.err).split('\n').filter((l) => /autoPassLowestTier/.test(l)).length;
  const s = fcli(d, ['start', c.id]); assert.equal(s.code, 0, s.err); assert.equal(count(s), 1, 'start: ' + s.out + s.err);
  for (const args of [['list'], ['status'], ['show', c.id], ['sync']]) assert.equal(count(fcli(d, args)), 1, args.join(' '));
  for (const p of ['hello', 'go on', 'status?']) assert.doesNotMatch(say(d, p).out + say(d, p).err, /autoPassLowestTier/, 'the prompt hook does not repeat it');
});

// ---- a stopped flow gives its card back: building (or gate-b) goes back to ready, in the ledger and in the file ----
const BACK = /^\[factory\] Card 0001 was building; the flow was stopped, so it is back to ready\.$/m;
function building() { const d = factoryProject(); const c = card(d, 'Stop me'); toPlan(d, c); assert.match(say(d, 'ok').out, /approved the plan/); assert.equal(meta(c.file).status, 'building'); return { d, c }; }
test('/flow stop on a building card: the card goes back to ready (ledger and file), with one line', () => {
  const { d, c } = building(); const F = require(require('path').join(H.FACTORY, 'lib.js'));
  const r = say(d, '/flow stop'); assert.match(r.out, /The user stopped the flow/); assert.match(r.out, BACK); assert.equal((r.out.match(/is back to ready/g) || []).length, 1);
  assert.equal(meta(c.file).status, 'ready'); assert.equal(F.readLedger(d)['0001'].status, 'ready'); assert.equal(state(d).active, false);
  assert.equal(fcli(d, ['list']).out.includes('· ready ·'), true); assert.deepEqual(fcli(d, ['list']).out.match(/reconcil|put back/), null, 'no reconcile correction after it');
  assert.equal(fcli(d, ['set', c.id, 'status', 'ready']).code, 0, 'the card can start again'); assert.equal(fcli(d, ['start', c.id]).code, 0);
});
test('/flow reset on a building card: the card goes back to ready too, and a flow that never reached building leaves its card alone', () => {
  const { d, c } = building(); const r = say(d, '/flow reset'); assert.match(r.out, BACK); assert.equal(meta(c.file).status, 'ready'); assert.equal(L.readState(d), null);
  const e = factoryProject(); const c2 = card(e, 'Early stop'); assert.equal(fcli(e, ['start', c2.id]).code, 0); const s = say(e, '/flow stop');
  assert.doesNotMatch(s.out, /back to ready/); assert.equal(meta(c2.file).status, 'intake');
});
test('/flow off only pauses: the card stays building until the flow is stopped or resumed', () => {
  const { d, c } = building(); assert.doesNotMatch(say(d, '/flow off').out, /back to ready/); assert.equal(meta(c.file).status, 'building');
});
