'use strict';
// T9 (comfort): each page the user reads (questions, plan, result) gains four marks and a line to copy: flow page clear, long, unclear or
// missing, plus free words, above the approval line. No mark is fine; a mark approves nothing. The result page says to mark first: its
// ok closes the flow and sends the copy. Its reporting panel shows the marks of the earlier pages and one fixed line for a mark typed at
// this stop: added as typed, after the scrub (texts mode), the mark only and no words (numbers mode), nothing sent (reporting off).
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../../guards/test/helper');
const { fs, path, cp, project, cli, say, setState, gitInit } = H;
const B = require('../build-page.js');
const BUILD = path.join(__dirname, '..', 'build-page.js');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));
const LINES = ['flow page clear', 'flow page long:', 'flow page unclear:', 'flow page missing:'];
/** The marks box of a page: from its id to the next landmark the test names. */
const box = (html, until) => { const i = html.indexOf('id="marks"'); assert.ok(i > 0, 'the page has its marks'); const j = html.indexOf(until, i); assert.ok(j > i, 'the marks come before ' + until); return html.slice(i, j); };
const END = '</ul></div>'; // the end of the marks box itself (the new look has no fixed landmark after it)
const four = (b, pre) => { for (const l of LINES) assert.ok(b.includes('<code>' + l.replace('flow page ', 'flow page ' + (pre || '')) + '</code>'), 'the line to copy: ' + l); };

test('The plan page: four marks and a line to copy sit above the approval line; in a home the line names the project', () => {
  const s = B.render('plan', fx('plan'));
  const b = box(s, END); four(b); assert.match(b, /data-page="plan"/);
  assert.ok(s.indexOf('id="marks"') > s.indexOf('data-ticket='), 'after the tickets');
  assert.ok(s.indexOf('id="marks"') < s.indexOf('id="ok"'), 'before the approval button');
  assert.match(b, /no mark is fine/i); assert.match(b, /approves nothing/i);
  assert.doesNotMatch(b, /<script/, 'no script for the lines: they are copied as they are');
  four(box(B.render('plan', fx('plan'), { markName: 'a' }), END), 'a ');
  const evil = B.render('plan', fx('plan'), { markName: '<b>x</b>' }); assert.ok(!evil.includes('<b>x</b>'), 'the name is escaped');
});

test('The questions page: the marks sit under the questions list, before the answer buttons', () => {
  const q = B.render('questions', fx('questions'));
  const b = box(q, END); four(b); assert.match(b, /data-page="interview"/); // the new look calls the questions page "interview" (T11)
  assert.ok(q.indexOf('id="marks"') > q.indexOf('id="steps"'), 'inside the questions part');
  assert.ok(q.indexOf('id="marks"') < q.indexOf('id="auto"'), 'above the buttons that send the answer'); assert.doesNotMatch(q, /FLOW_MARKS/);
  four(box(B.render('questions', fx('questions'), { markName: 'a' }), END), 'a ');
});

test('The result page says mark first: its ok closes the flow; the marks lead the page', () => {
  const x = B.render('explain', fx('explain'));
  const b = box(x, END); four(b); assert.match(b, /data-page="result"/);
  assert.match(b, /Mark this page first/); assert.match(b, /closes the flow/); assert.doesNotMatch(x, /FLOW_MARKS/);
  assert.ok(x.indexOf('id="marks"') < x.indexOf('>Understand<') && x.indexOf('id="marks"') < x.indexOf('id="approve"'), 'the marks lead the page, before everything else');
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
  assert.ok(box(html, END), 'the result page carries its own marks');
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
