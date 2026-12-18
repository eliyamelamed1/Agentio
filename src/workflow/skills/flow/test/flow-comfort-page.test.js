'use strict';
// T9 (comfort): each page the user reads (questions, plan, result) once carried four marks and a line to copy (flow page clear, long,
// unclear or missing, plus free words) above the approval line. Since the phone layout B (owner, 18 Dec) no page shows them: the marks
// are typed in the chat only (the typed verbs still work), so these tests check each page carries none and keeps its own buttons. The
// result page's reporting panel still shows the marks of the earlier pages and one fixed line for a mark typed at this stop (the mark
// only and no words in numbers mode, nothing sent with reporting off).
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../../guards/test/helper');
const { fs, path, cp, project, cli, say, setState, gitInit } = H;
const B = require('../build-page.js');
const BUILD = path.join(__dirname, '..', 'build-page.js');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));
/** A page with no marks: no box, no line to copy, no words asking for a mark. */
const noMarks = (html, what) => {
  assert.doesNotMatch(html, /id="marks"|class="pmarks|data-page-mark|<code>flow page /, what + ': no marks box and no line to copy');
  assert.doesNotMatch(html, /How did this page read|Mark this page|no mark is fine/, what + ': no words asking for a mark');
};

test('The plan page: no marks and no line to copy, in a home or not; its approval button stays', () => {
  const s = B.render('plan', fx('plan'));
  noMarks(s, 'plan'); assert.ok(s.indexOf('id="ok"') > s.indexOf('data-ticket='), 'the approval button after the tickets');
  noMarks(B.render('plan', fx('plan'), { markName: 'a' }), 'plan in a home');
  const evil = B.render('plan', fx('plan'), { markName: '<b>x</b>' }); assert.ok(!evil.includes('<b>x</b>'), 'the name is never written raw');
});

test('The questions page: no marks under the questions list; the answer buttons stay', () => {
  const q = B.render('questions', fx('questions'));
  noMarks(q, 'questions'); assert.ok(q.indexOf('id="auto"') > q.indexOf('id="steps"'), 'the buttons that send the answer');
  assert.doesNotMatch(q, /FLOW_MARKS/);
  noMarks(B.render('questions', fx('questions'), { markName: 'a' }), 'questions in a home');
});

test('The result page asks for no mark before its ok; its approval button stays', () => {
  const x = B.render('explain', fx('explain'));
  noMarks(x, 'result'); assert.doesNotMatch(x, /FLOW_MARKS/);
  assert.ok(x.indexOf('>Understand<') > 0 && x.indexOf('id="approve"') > 0, 'the page and its ok');
});

// ---- the final page's panel, built by the command line for a flow whose plan page was marked ----
function marked(mode) {
  const d = gitInit(project()); assert.equal(say(d, 'flow report ' + mode).code, 0);
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  setState(d, { phase: 'plan' }); assert.match(say(d, 'flow page long: too many tasks').out, /Kept in the record/);
  setState(d, { phase: 'explain', approvals: { plan: true, explain: false } });
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(fx('explain')));
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env }); assert.equal(r.status, 0, 'the page builds: ' + r.stderr);
  const html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); const m = /^var X=(.*);$/m.exec(html); assert.ok(m);
  return { html, p: (JSON.parse(m[1]).find((x) => x.special === 'rec') || {}).rpt };
}
const blocks = (body) => Array.from(String(body).matchAll(/```json\n([\s\S]*?)\n```/g)).map((m) => JSON.parse(m[1]));

test('The final panel, texts mode: the earlier marks, and the line that a mark typed now is added as typed, after the scrub', () => {
  const { html, p } = marked('on'); assert.ok(p, 'a reporting panel');
  assert.deepEqual(p.marks, ['Questions page: not marked', 'Plan page: long'], 'the marks of the earlier pages');
  assert.match(p.markNote, /mark you type now .*added to this copy as typed, after the scrub/i, 'the one sent text the panel does not show');
  const [nums, more] = blocks(p.body); assert.equal(nums.comfort.pages.plan.mark, 'long'); assert.deepEqual(more.texts.marks, ['plan page, long: too many tasks']);
  noMarks(html, 'the result page'); // the marks are typed in the chat; the page shows none of its own
});

test('The final panel, numbers mode: the mark only, no words; reporting off: nothing is sent', () => {
  const n = marked('numbers').p;
  assert.match(n.markNote, /mark only, no words/i); assert.doesNotMatch(n.markNote, /after the scrub/);
  assert.equal(blocks(n.body).length, 1); assert.equal(blocks(n.body)[0].comfort.pages.plan.mark, 'long'); assert.ok(!n.body.includes('too many tasks'), 'no words');
  const o = marked('off').p;
  assert.equal(o.state, 'off'); assert.match(o.markNote, /nothing is sent/i); assert.deepEqual(o.marks, ['Questions page: not marked', 'Plan page: long'], 'the marks still show');
  const page = marked('on').html; // the result page draws both: the marks so far and the note (parts/result.js)
  assert.ok(page.includes('Page marks so far: Questions page: not marked · Plan page: long'), 'the marks so far'); assert.match(page, /id="marknote"/, 'the note');
});
