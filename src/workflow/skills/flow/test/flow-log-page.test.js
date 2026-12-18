'use strict';
// T5 (flow logs): the final page's Record part holds one reporting panel.
//  - Before the approval: reporting on or off and, when on, the copy exactly as it will be posted (the panel calls the sender's own
//    copy() and body()); a text line the scrub refused is left out of the copy and named on the panel.
//  - After the post, the sender rebuilds the page: the copy with its link, or the reason it was not sent.
//  - Numbers mode: the panel shows no text. Reporting off: "Not reported: reporting is off".
//  - A page mark typed at the result stop (T9) is counted, its words are never sent (flow 2 T6: typed words are kept as sha256 only).
// The GitHub tool is a stand-in program put first on the PATH: nothing here reaches GitHub or the network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): the final approvals here start the report sender, which must outlive its hook as an orphan
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../../guards/test/helper');
const { fs, path, cp, project, cli, say, setState, gitInit, tmp, L } = H;
const BUILD = path.join(__dirname, '..', 'build-page.js');
const { withoutLook } = require('./live-page.js');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));

// ---- the stand-in GitHub tool: logs each call, answers like gh; the file "fail" in its folder makes every call fail ----
const GH = tmp('fakegh-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const comment = args[0] === 'issue' && args[1] === 'comment';
let stdin = ''; if (comment || args[1] === 'create') { try { stdin = fs.readFileSync(0, 'utf8'); } catch (e) { stdin = ''; } }
fs.appendFileSync(D + '/log.jsonl', JSON.stringify({ args, stdin }) + '\\n');
const has = (f) => fs.existsSync(D + '/' + f);
if (has('fail')) { process.stderr.write('HTTP 401: Bad credentials\\n'); process.exit(1); }
if (args[0] === 'api' && args[1] === 'user') { process.stdout.write('tester\\n'); process.exit(0); }
if (args[0] === 'issue' && args[1] === 'list') { process.stdout.write(has('issue') ? '[{"number":7,"title":"Flow reports"}]' : '[]'); process.exit(0); }
if (args[0] === 'issue' && args[1] === 'create') { fs.writeFileSync(D + '/issue', ''); process.stdout.write('https://github.com/eliyamelamed1/Agentio/issues/7\\n'); process.exit(0); }
if (comment) { process.stdout.write('https://github.com/eliyamelamed1/Agentio/issues/7#issuecomment-1\\n'); process.exit(0); }
process.stderr.write('unknown gh call: ' + args.join(' ') + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;
const failing = (on) => (on ? fs.writeFileSync(GH + '/fail', '') : fs.rmSync(GH + '/fail', { force: true }));
const comments = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((c) => c.args[0] === 'issue' && c.args[1] === 'comment'); } catch (e) { return []; } };
/** The JSON blocks of a comment: [numbers] or [numbers, { texts }]. */
const blocks = (body) => Array.from(String(body).matchAll(/```json\n([\s\S]*?)\n```/g)).map((m) => JSON.parse(m[1]));

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function waitFor(fn, ms) { const end = Date.now() + (ms || 25000); let v = fn(); while (!v && Date.now() < end) { sleep(150); v = fn(); } return v; }
const sent = (d) => L.readJson(d + '/docs/flow-stats/reported.json', {});
const recordOf = (d) => path.posix.basename(H.state(d).statsFile);

// ---- a flow at its result stop, and the page as the build command writes it ----
const PLAN = { spec: { title: 'Lock an account after failed logins', why: 'Anyone could guess passwords without a limit.', how: 'Count failed tries and refuse the 6th, see src/auth/login.ts', agreed: fx('plan').spec.agreed } };
const fresh = () => gitInit(project());
function atExplain(d) {
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  setState(d, { phase: 'explain' });
  fs.writeFileSync(d + '/.flow/RETRO.md', '# RETRO\n\n- The red test caught a wrong field\n- Keep helpers in src/util/dates.js\n');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify(PLAN)); fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(fx('explain'))); // after the record was first written: the panel reads them fresh
  return d;
}
function build(d) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env });
  assert.equal(r.status, 0, 'the page builds: ' + r.stderr);
  return fs.readFileSync(d + '/.flow/explain.html', 'utf8');
}
/** The reporting panel in the Record item's data. */
const panelOf = (html) => { const m = /^var X=(.*);$/m.exec(html); assert.ok(m, 'the page holds its items'); return (JSON.parse(m[1]).find((x) => x.special === 'rec') || {}).rpt; };
const livePanel = (d) => { try { return panelOf(fs.readFileSync(d + '/.flow/explain.html', 'utf8')); } catch (e) { return null; } };

test('Reporting off: the Record part says "Not reported: reporting is off" and shows no copy', () => {
  const d = fresh(); atExplain(d); const html = build(d); const p = panelOf(html);
  assert.ok(p, 'the Record part has a reporting panel');
  assert.equal(p.state, 'off'); assert.match(p.line, /^Not reported: reporting is off/); assert.ok(!p.body, 'no copy is shown: nothing is sent');
  // the page draws the panel (parts/result.js reporting()): its line is on the page, and with no copy there is no "exact comment"
  assert.match(html, /id="reporting"/); assert.ok(html.includes(p.line), 'the panel line is drawn'); assert.doesNotMatch(withoutLook(html), /The exact comment/); // the live look's word list is not the page
});

test('A chat page (no flow state) has no reporting panel', () => {
  const d = tmp('flowchat-'); fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(fx('explain')));
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); const r = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr); assert.equal(panelOf(fs.readFileSync(d + '/.flow/explain.html', 'utf8')), null);
});

test('Texts mode: the panel shows the exact comment; its texts are the texts the sender posts; a refused line is named', () => {
  const d = fresh(); assert.equal(say(d, 'flow report on').code, 0); atExplain(d);
  const p = panelOf(build(d)); assert.ok(p, 'the Record part has a reporting panel');
  assert.equal(p.state, 'will'); assert.equal(p.mode, 'texts'); assert.match(p.line, /on \(numbers and texts\)/);
  const [nums, more] = blocks(p.body); assert.ok(nums && more, 'a numbers block and a texts block');
  assert.equal(more.texts.task, 'add login'); assert.equal(nums.texts, undefined, 'the numbers block holds no text');
  assert.ok(more.texts.advice.includes(fx('explain').improve[0]), 'the advice written after the record is on the panel (read fresh)');
  assert.deepEqual(more.texts.lessons, ['The red test caught a wrong field'], 'a line with a path is left out of the copy');
  assert.ok(!p.body.includes('dates.js') && !p.body.includes('login.ts'), 'a refused line is nowhere in the copy');
  assert.ok(p.dropped.some((x) => x.field === 'lessons' && x.why === 'a path' && x.text.includes('dates.js')), 'the refused lesson is named on the panel');
  assert.ok(p.dropped.some((x) => x.field === 'plan' && x.why === 'a path' && x.text.includes('login.ts')), 'the refused plan line is named on the panel');
  // The approval posts the same texts.
  const before = comments().length; assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => sent(d)[file]), 'sent'); const posted = comments().slice(before); assert.equal(posted.length, 1);
  const [pn, pm] = blocks(posted[0].stdin);
  assert.deepEqual(pm, more, 'the texts on the panel are exactly the texts in the sent copy');
  assert.deepEqual(Object.keys(pn).sort(), Object.keys(nums).sort(), 'the same fields are sent as shown');
  assert.match(say(d, 'what next').out, /^(?![\s\S]*never finished)/, 'the sender finished');
});

test('Numbers mode: the panel shows no texts, and none are posted', () => {
  const d = fresh(); assert.equal(say(d, 'flow report numbers').code, 0); atExplain(d);
  const p = panelOf(build(d)); assert.ok(p, 'the Record part has a reporting panel');
  assert.equal(p.mode, 'numbers'); assert.match(p.line, /numbers only/);
  assert.equal(blocks(p.body).length, 1, 'one block: the numbers'); assert.equal(blocks(p.body)[0].texts, undefined);
  assert.ok(!p.body.includes('add login') && !p.body.includes(fx('explain').improve[0]), 'no text of the flow on the panel'); assert.deepEqual(p.dropped, []);
  const before = comments().length; assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => sent(d)[file]), 'sent'); const posted = comments().slice(before)[0];
  assert.equal(blocks(posted.stdin).length, 1); assert.deepEqual(Object.keys(blocks(posted.stdin)[0]).sort(), Object.keys(blocks(p.body)[0]).sort());
});

// Since flow 2's T6 the owner's typed words are never sent (the committed stats record keeps them as sha256, the report scrub drops a
// hash): the mark typed at the result stop counts in the numbers, its words are not in the copy.
test('A mark typed at the result stop is not sent as text: the posted marks are the panel\'s, its words are nowhere in the copy', () => {
  const d = fresh(); assert.equal(say(d, 'flow report on').code, 0); atExplain(d);
  const shown = panelOf(build(d)); assert.match(shown.markNote, /as typed, after the scrub/, 'the panel says so in one fixed line');
  assert.match(say(d, 'flow page long: the record part was long').out, /Kept in the record/);
  const before = comments().length; assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
  assert.ok(waitFor(() => sent(d)[file]), 'sent'); const posted = comments().slice(before); assert.equal(posted.length, 1);
  const [pn, pm] = blocks(posted[0].stdin); const [nums, more] = blocks(shown.body);
  assert.deepEqual(pm.texts.marks, more.texts.marks, 'the mark typed at the result stop is not added to the sent texts');
  assert.ok(!posted[0].stdin.includes('the record part was long'), 'the typed words are not in the posted text');
  assert.deepEqual(Object.assign({}, pm.texts, { marks: more.texts.marks }), more.texts, 'every other text is the one the panel showed');
  assert.equal(pn.comfort.pages.result.mark, 'long'); assert.equal(nums.comfort.pages.result.mark, 'not marked', 'the panel was built before the mark');
});

test('After the post the page is rebuilt: sent with its link; the closing line says the copy was the page\'s', () => {
  const d = fresh(); say(d, 'flow report on'); atExplain(d); const shown = panelOf(build(d)); assert.ok(shown, 'a panel before the approval');
  const ok = say(d, 'ok'); assert.equal(ok.code, 0); assert.match(ok.out, /the copy the final page showed/, 'the closing line');
  const p = waitFor(() => { const q = livePanel(d); return q && q.state === 'sent' ? q : null; });
  assert.ok(p, 'the sender rebuilt the page with the result'); assert.match(p.line, /^Reported: sent as one comment/);
  assert.equal(p.url, 'https://github.com/eliyamelamed1/Agentio/issues/7#issuecomment-1');
  assert.deepEqual(blocks(p.body)[1], blocks(shown.body)[1], 'the panel after the post shows the texts that were sent');
});

test('A post that failed: the page is rebuilt with the reason and the copy that was not sent; a retry makes it sent', () => {
  const d = fresh(); say(d, 'flow report on'); atExplain(d); build(d);
  failing(true); try {
    assert.equal(say(d, 'ok').code, 0); const file = recordOf(d);
    const p = waitFor(() => { const q = livePanel(d); return q && q.state === 'failed' ? q : null; });
    assert.ok(p, 'the sender rebuilt the page with the failure'); assert.match(p.line, /^Not sent: .*Bad credentials/); assert.equal(sent(d)[file], undefined, 'nothing is marked sent');
    assert.ok(p.body && blocks(p.body).length === 2, 'the copy that was not sent is still shown'); assert.equal(p.url, null);
  } finally { failing(false); }
  const r = cli(d, 'report', 'send'); assert.equal(r.code, 0, r.out + r.err);
  const q = livePanel(d); assert.ok(q && q.state === 'sent', 'the retry rebuilt the page: sent'); assert.ok(q.url);
});
