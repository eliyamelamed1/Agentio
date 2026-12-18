'use strict';
// Private stats (issue 125, flow 2; the owner approved it on 18 Dec): the committed stats record keeps the owner's typed words (page
// marks and the interview's unclear notes) as "sha256:<hex>", never the words. The local log keeps the words, so the retro still
// learns. A report still matches: the sender hashes the texts the page showed the same way, so it never falls back to numbers.
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, project, cli, say, state, setState, ROOT } = H;
const T = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-timeline.js'));
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));
const RS = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report-send.js'));
const crypto = require('crypto');
const sha = (t) => 'sha256:' + crypto.createHash('sha256').update(String(t)).digest('hex');

const WORDS = 'too many tasks on one screen';
const UNCLEAR = 'what the second option costs was not said';

test('Private stats: when a flow with page marks writes its record and its report is sent, should keep their sha256, never the words, and the report hash still match', () => {
  const d = project();
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  T.add(d, { k: 'interview', fix: false, unclear: UNCLEAR });
  assert.equal(say(d, 'flow page long: ' + WORDS).code, 0);
  setState(d, { phase: 'explain' }); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  const text = fs.readFileSync(d + '/' + state(d).statsFile, 'utf8'); const rec = JSON.parse(text);
  assert.ok(!text.includes(WORDS) && !text.includes(UNCLEAR), 'no typed words in the committed record');
  assert.deepEqual(rec.texts.unclear, [sha(UNCLEAR)]);
  assert.equal(rec.texts.marks.length, 1); assert.match(rec.texts.marks[0], /^sha256:[0-9a-f]{64}$/);
  // The local log keeps the words: the retro still learns.
  assert.ok(T.read(d).some((e) => e.unclear === UNCLEAR));
  assert.ok(ST.texts(d, state(d)).unclear.includes(UNCLEAR), 'the page shows the words to the owner');
  // The report: the page's texts and the record's hash the same.
  assert.equal(RS.textsHash(rec.texts), RS.textsHash(ST.texts(d, state(d))));
  assert.notEqual(RS.textsHash(rec.texts), 'none');
});
