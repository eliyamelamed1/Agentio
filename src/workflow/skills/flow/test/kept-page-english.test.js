'use strict';
// The kept result page (#149): an Auto run keeps its result page in the repo (docs/flow-runs/<id>/result.html), and the repo's facts scan
// refuses Hebrew letters. The live page keeps its Hebrew switch; the kept copy is built English only: no switch, no Hebrew strings, no
// chat (it needs the live artifact), stamped with the sha1 of the live page it was built with.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');
const TMP = require('../../../../../test/tmp.js');
const { resultPage } = require('../parts/result.js');

const FX = path.join(__dirname, 'fixtures');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(FX, n + '.json'), 'utf8'));
const HEBREW = /[\u0590-\u05FF]/;
const hebrewAt = (html) => { const at = html.search(HEBREW); return at < 0 ? '' : html.slice(Math.max(0, at - 80), at + 40); };

test('Kept page English only: when the result page is built for keeping, should carry no Hebrew letter, no switch and no chat', () => {
  const html = resultPage(fx('explain'), { dir: path.join(FX, 'pages'), englishOnly: true });
  assert.equal(hebrewAt(html), '', 'Hebrew found');
  assert.doesNotMatch(html, /id="ivsw"/, 'no language switch');
  assert.doesNotMatch(html, /function chat\(/, 'no page chat');
  assert.doesNotMatch(html, /iv-lang/, 'the early script never turns the page Hebrew');
  assert.match(html, /id="ivthb"/, 'the rest of the look stays (theme menu)');
});

test('Kept page English only: when the live result page is built, should keep its Hebrew switch and chat', () => {
  const html = resultPage(fx('explain'), { dir: path.join(FX, 'pages') });
  assert.match(html, /id="ivsw"/);
  assert.match(html, /function chat\(/);
  assert.match(html, HEBREW, 'the switch has its Hebrew strings');
});

test('Kept page English only: when the explain page is built, should also write .flow/explain-kept.html, English only, stamped with the live page\'s sha1', () => {
  const dir = TMP.make('kept-page-');
  fs.mkdirSync(dir + '/.flow', { recursive: true });
  fs.writeFileSync(dir + '/.flow/explain.json', JSON.stringify(fx('explain')));
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'build-page.js'), 'explain', '--dir', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const live = fs.readFileSync(dir + '/.flow/explain.html', 'utf8');
  assert.match(live, /id="ivsw"/, 'the live page keeps the switch');
  const kept = fs.readFileSync(dir + '/.flow/explain-kept.html', 'utf8');
  assert.equal(hebrewAt(kept), '', 'Hebrew found in the kept copy');
  assert.doesNotMatch(kept, /id="ivsw"/);
  const sha = crypto.createHash('sha1').update(live).digest('hex');
  assert.ok(kept.startsWith('<!-- kept copy of explain.html sha1:' + sha + ' -->\n'), 'stamp: ' + kept.slice(0, 90));
});
