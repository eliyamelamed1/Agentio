'use strict';
const TMP = require('../../../test/tmp.js');
// T8: the board's interview pages are rebuilt from the parts, and the saved answers (answers/main {ans:[option index], mode, submitted})
// must still line up: same question count, same question order, same option count and order per question. Topics, never importance.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const R = require(path.join(ROOT, 'src', 'scripts', 'rebuild-interviews.js'));
const GROUPS = ['Behavior', 'Scope', 'Verification', 'Cost & limits'];

const opt = (t, d, rec) => ({ t, d, rec: !!rec });
const OLD_Q = [
  { sec: 'Important', tag: null, title: 'Where do answers live on a local page?', hint: '', short: 'Where do answers live…', opts: [opt('Database only', '+ nothing new. − offline loses the rule'), opt('A tiny server', '+ fully local. − one more process', true), opt('localStorage', '+ simple. − owner moves a file')] },
  { sec: 'Medium', tag: null, title: 'How do we check the new page?', hint: '', short: 'How do we check', opts: [opt('Screenshots', '+ you see it. − a few minutes', true), opt('Tests only', '+ fast. − misses the look')] },
  { sec: 'Medium', tag: null, title: 'How long may this take?', hint: '', short: 'How long', opts: [opt('A day', ''), opt('A week', '+ polished. − slower', true)] },
  { sec: 'Less important', tag: null, title: 'Which pages get the new look?', hint: '', short: 'Which pages', opts: [opt('Only one', '+ small. − others stay old', true), opt('Every page', '+ one look. − big change')] },
];
const OLD_PAGE = (q) => '<!doctype html><html><head><title>Questions: #7 Sample task</title></head><body><script>\nconst TITLE = "#7 Sample task";\nconst LS = "iv7";\nconst Q = '
  + JSON.stringify(q, null, 1).replace(/</g, '\\u003c') + ';\nfunction buildLines(){ return []; }\nconst lab = k => k;\n</script></body></html>';
const BOARD_Q = [{ id: 'q7-1', issue: 7, title: 'Sample task', imp: 'Important', q: 'Where do answers live on a local page?', opts: [{ k: 'A', label: 'Database only' }, { k: 'B', label: 'A tiny server' }, { k: 'C', label: 'localStorage' }], pick: 'B', why: 'Fully local.' }];

function world(oldQ, boardQ) {
  const d = TMP.make('agentiorebuild-').replace(/\\/g, '/');
  fs.mkdirSync(path.join(d, 'interviews', '7'), { recursive: true });
  fs.writeFileSync(path.join(d, 'interviews', '7', 'index.html'), OLD_PAGE(oldQ || OLD_Q));
  fs.writeFileSync(path.join(d, 'q.json'), JSON.stringify(boardQ || BOARD_Q));
  fs.writeFileSync(path.join(d, 'ivmap.json'), JSON.stringify({ 7: 'https://claude.ai/artifact/abc' }));
  return d;
}
const dataOf = (html) => { const m = html.match(/const D = (\{[\s\S]*?\});\nconst CERT_GOAL/); assert.ok(m, 'the page holds its data'); return JSON.parse(m[1]); };

test('The rebuilt page has the same questions in the same order and the same options in the same order', () => {
  const d = world(); const r = R.rebuild(7, d);
  const D = dataOf(r.html);
  assert.equal(D.q.length, OLD_Q.length, 'answers count before = after');
  assert.deepEqual(D.q.map((q) => q.title), OLD_Q.map((q) => q.title), 'same question order');
  assert.deepEqual(D.q.map((q) => q.opts.length), OLD_Q.map((q) => q.opts.length), 'same option counts');
  D.q.forEach((q, k) => { assert.deepEqual(q.opts.map((o) => o.t), OLD_Q[k].opts.map((o) => o.t), 'same option order, question ' + k); assert.equal(q.opts.findIndex((o) => o.rec), OLD_Q[k].opts.findIndex((o) => o.rec), 'same recommended option, question ' + k); });
  assert.deepEqual(r.summary, { issue: 7, questions: 4, url: 'https://claude.ai/artifact/abc' });
});

test('Groups are topics, never importance', () => {
  const D = dataOf(R.rebuild(7, world()).html);
  for (const q of D.q) assert.ok(GROUPS.includes(q.sec), 'a topic: ' + q.sec);
  assert.deepEqual(D.q.map((q) => q.sec), ['Behavior', 'Verification', 'Cost & limits', 'Scope']);
  assert.ok(!/Important|Medium/.test(JSON.stringify(D.q.map((q) => q.sec))));
});

test('The board question gives the recommendation reason; an option with no pros or cons stays an option', () => {
  const D = dataOf(R.rebuild(7, world()).html);
  assert.match(D.q[0].opts[1].d, /Fully local\.$/);
  assert.equal(D.q[2].opts[0].t, 'A day');
});

test('A board question with another option count than the old page is refused, and so is a shape that differs', () => {
  const bad = JSON.parse(JSON.stringify(BOARD_Q)); bad[0].opts.pop();
  assert.throws(() => R.rebuild(7, world(null, bad)), /option count/);
  assert.throws(() => R.rebuild(8, world()), /no old page/);
  const D = dataOf(R.rebuild(7, world()).html);
  const less = JSON.parse(JSON.stringify(D)); less.q[1].opts.pop(); assert.throws(() => R.sameShape(OLD_Q, less.q), /option count/);
  const fewer = JSON.parse(JSON.stringify(D)); fewer.q.pop(); assert.throws(() => R.sameShape(OLD_Q, fewer.q), /question count/);
  const swapped = JSON.parse(JSON.stringify(D)); swapped.q.reverse(); assert.throws(() => R.sameShape(OLD_Q, swapped.q), /order/);
});

test('The command writes <out>/<n>/index.html and prints one JSON summary per issue; a mismatch exits 1 and writes nothing', () => {
  const d = world(); const out = path.join(d, 'out');
  const run = (from) => cp.spawnSync(process.execPath, [path.join(ROOT, 'src', 'scripts', 'rebuild-interviews.js'), '--issues', '7', '--from', from + '/', '--out', out], { encoding: 'utf8' });
  const ok = run(d); assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout.trim().split('\n')[0]), { issue: 7, questions: 4, url: 'https://claude.ai/artifact/abc' });
  assert.ok(fs.existsSync(path.join(out, '7', 'index.html')));
  const bad = JSON.parse(JSON.stringify(BOARD_Q)); bad[0].opts.pop(); const e = world(null, bad); const out2 = path.join(e, 'out');
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'src', 'scripts', 'rebuild-interviews.js'), '--issues', '7', '--from', e + '/', '--out', out2], { encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stderr, /refused/); assert.ok(!fs.existsSync(path.join(out2, '7')));
});
