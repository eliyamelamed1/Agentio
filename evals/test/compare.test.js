'use strict';
// The verdict rule of the flow-against-a-plain-prompt eval (evals/compare.md). A wrong verdict would mislead every later decision about the flow.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { decide } = require(path.join(__dirname, '..', 'compare.js'));
const spec = { runsPerSide: 1, rule: { winsNeeded: 3 }, tasks: { t1: {}, t2: {}, t3: {}, t4: {}, t5: {} } };
const run = (score, testsPassed, tokens) => ({ score, testsPassed, testsTotal: 4, tokens, ms: 1000, lines: 10 });
const of = (pairs) => Object.fromEntries(pairs.map(([a, b], i) => ['t' + (i + 1), { A: [run(a, 4, 300)], B: [run(b, 4, 100)] }]));

test('the verdict: the flow wins on 3 of 5 higher scores and no fewer hidden tests; else it does not, with every reason; the token ratio either way', () => {
  const win = decide(spec, of([[8, 5], [7, 6], [9, 4], [3, 6], [5, 5]]));
  assert.equal(win.verdict, 'flow wins'); assert.deepEqual([win.wins, win.losses, win.ties], [3, 1, 1]); assert.equal(win.tokenRatio, 3); assert.deepEqual(win.why, []);
  const two = decide(spec, of([[8, 5], [7, 6], [4, 4], [3, 6], [5, 5]]));
  assert.equal(two.verdict, 'flow does not win'); assert.match(two.why.join(), /higher on 2 of 5 tasks \(needs 3\)/);
  const fewer = of([[8, 5], [7, 6], [9, 4], [3, 6], [5, 5]]); fewer.t4.A[0].testsPassed = 1;
  const f = decide(spec, fewer); assert.equal(f.flowWins, false); assert.match(f.why.join(), /fewer hidden tests \(17 against 20\)/);
  // Close: a task decided by a point or less (here t2, 7 to 6) that flips the verdict when it goes the other way; then a second round runs.
  assert.equal(win.close, true); assert.equal(decide(spec, of([[8, 5], [9, 6], [9, 4], [9, 6], [2, 5]])).close, false);
  // A second round's runs are averaged with the first.
  const avg = of([[8, 5], [7, 6], [9, 4], [3, 6], [5, 5]]); avg.t2.A.push(run(4, 4, 300)); assert.equal(decide(spec, avg).wins, 2);
  const missing = of([[8, 5], [7, 6], [9, 4], [3, 6]]); assert.equal(decide(spec, missing).verdict, 'not enough runs'); assert.match(decide(spec, missing).why.join(), /t5: needs 1 run/);
});
