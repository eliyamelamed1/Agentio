'use strict';
// Private words (issue 128, in #125 part 9): the run folder an Auto flow commits (docs/flow-runs/<id>/: result.html, log.jsonl) keeps
// each of the owner's typed messages as its sha256, never the words: the repo is public, and the facts scan fails on Hebrew letters.
// The receipt quotes of the result page (<q>…</q>), and the page marks' words and the unclear notes of the log, are what the owner typed.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const H = require('./helper');
const { fs } = H;
const S = require('../flow-stats');
const T = require('../flow-timeline');
const FACTS = require('../../../scripts/facts-scan.js');

const said = '\u05d0\u05e0\u05d9 \u05e8\u05d5\u05e6\u05d4 \u05de\u05d9\u05d6\u05d5\u05d2 \u05d0\u05d5\u05d8\u05d5\u05de\u05d8\u05d9'; // a Hebrew message the owner typed
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

test('Private words: when the owner\'s message holds a private fact, should leave a committed page that passes the facts scan', () => {
  const d = H.project(); H.at(d, 'explain');
  fs.writeFileSync(d + '/.flow/explain.html', '<html><body><h3>Approvals</h3><table><tr><td>10:00</td><td>the plan <q>' + said + ' &amp; go</q></td></tr></table><script>const X = ' + JSON.stringify({ rc: [['10:00', 'the plan', said + ' & go']] }) + ';</script></body></html>');
  T.add(d, { k: 'mark', page: 'plan', mark: 'unclear', words: said });
  T.add(d, { k: 'interview', fix: false, unclear: said });
  const rel = S.writeRun(d, H.state(d));
  const page = fs.readFileSync(d + '/' + rel + '/result.html', 'utf8');
  const log = fs.readFileSync(d + '/' + rel + '/log.jsonl', 'utf8');
  for (const [f, t] of [['result.html', page], ['log.jsonl', log]]) {
    assert.doesNotMatch(t, /[\u0590-\u05FF]/, f + ' holds the typed words');
    assert.deepEqual(FACTS.scanText(rel + '/' + f, t, [], null, true).filter((h) => h.pattern === 'hebrew'), [], f);
  }
  assert.match(page, new RegExp('<q>sha256:' + sha(said + ' & go') + '</q>'), 'the receipt keeps the message\'s sha256');
  assert.match(page, /<td>10:00<\/td><td>the plan /, 'time and what stay');
  assert.ok(log.includes('sha256:' + sha(said)), 'the log keeps the sha256 of the words');
  assert.ok(T.read(d).some((e) => e.words === said), 'the local log (out of the repo) keeps the words');
});

test('Private words: the page-mark words and unclear notes the reporting panel copies leave the committed page as their sha256 (review of #125)', () => {
  const d = H.project(); H.at(d, 'explain');
  const mark = said + ' "too long" <here>'; const note = 'the second step was unclear to me';
  T.add(d, { k: 'mark', page: 'plan', mark: 'long', words: mark }); T.add(d, { k: 'interview', fix: false, unclear: note });
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const json = JSON.stringify({ rpt: { copy: 'plan page, long: ' + mark + '\nunclear: ' + note } }).replace(/</g, '\\u003c');
  fs.writeFileSync(d + '/.flow/explain.html', '<html><body><pre>plan page, long: ' + esc(mark) + '\nunclear: ' + esc(note) + '</pre><script>const X = ' + json + ';</script></body></html>');
  const page = fs.readFileSync(d + '/' + S.writeRun(d, H.state(d)) + '/result.html', 'utf8');
  assert.doesNotMatch(page, /[\u0590-\u05FF]|too long|second step/, page);
  assert.equal(page.split('sha256:' + sha(mark)).length - 1, 2); assert.equal(page.split('sha256:' + sha(note)).length - 1, 2);
});

test('Private words: a short quote ("1", "ok") is hashed only where it is a quote, never elsewhere on the page (review of #125)', () => {
  const d = H.project(); H.at(d, 'explain');
  const rest = '<style>.a{width:1px}</style><a href="#ok">ok 2026-12-18 10:01</a>';
  fs.writeFileSync(d + '/.flow/explain.html', '<html><body>' + rest + '<table><tr><td>10:00</td><td>the result <q>ok</q> <q>1</q></td></tr></table><script>const X = ' + JSON.stringify({ rc: [['10:00', 'the result', 'ok'], ['10:01', 'x', '1']], n: 1 }) + ';</script></body></html>');
  const page = fs.readFileSync(d + '/' + S.writeRun(d, H.state(d)) + '/result.html', 'utf8');
  assert.ok(page.includes(rest), 'the rest of the page is untouched');
  assert.ok(page.includes('<q>sha256:' + sha('ok') + '</q>') && page.includes('"sha256:' + sha('1') + '"'), page);
  assert.ok(page.includes('"n":1'), 'a number in the data stays');
});

test('Private words: a plan change the supervisor took from the owner\'s message: its words leave the committed page as their sha256 (review of #125)', () => {
  const d = H.project(); H.at(d, 'explain');
  const words = said + ' <now> & "then"\nsecond line';
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // The real page carries the items as JSON in a script (parts/result-items.js safeJson); an older page as escaped HTML.
  const json = JSON.stringify({ files: [['Plan change, your words: ' + words, 'approved: it fits']] }).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
  fs.writeFileSync(d + '/.flow/explain.html', '<html><body><ul><li>Plan change, your words: ' + esc(words) + '</li></ul><script>const X = ' + json + ';</script></body></html>');
  const SV = require('../flow-supervisor'); const was = SV.list;
  SV.list = () => [{ kind: 'replan', what: words, verdict: 'approved', why: 'it fits' }, { kind: 'unlock', what: 'src/a.test.js', verdict: 'approved' }];
  try {
    const rel = S.writeRun(d, H.state(d));
    const page = fs.readFileSync(d + '/' + rel + '/result.html', 'utf8');
    assert.doesNotMatch(page, /[\u0590-\u05FF]|second line|\\u003cnow/); assert.ok(page.includes('Plan change, your words: sha256:' + sha(words)), page);
    assert.equal(page.split('sha256:' + sha(words)).length - 1, 2, 'both forms');
  } finally { SV.list = was; }
});
