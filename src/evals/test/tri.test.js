'use strict';
// The three-way eval's scoring (evals/tri.md): who wins a task, how the blind judges are tallied, the verdict, and the texts the runner
// sends and reads. A wrong rule here would tell the owner to keep or drop Agentio on bad numbers.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const T = require(path.join(__dirname, '..', 'tri.js'));

const run = (p, total = 10, extra = {}) => Object.assign({ testsPassed: p, testsTotal: total, tokens: 1000, ms: 60000 }, extra);
const task = (a, z, p) => ({ agentio: run(a, 10, { tokens: 10000 }), peer: run(z), plain: run(p) });
// One verdict per model and order: `win` names the pair member each model picks in both orders.
const judged = (win) => ['sonnet', 'opus'].flatMap((model) => [['agentio', 'peer'], ['agentio', 'plain'], ['peer', 'plain']].flatMap((pair) =>
  ['ab', 'ba'].map((order) => ({ model, pair, order, winner: (win[pair.join('-')] || 'tie') }))));
const agentioBest = judged({ 'agentio-peer': 'agentio', 'agentio-plain': 'agentio', 'peer-plain': 'peer' });

test('a task is won only by more hidden tests than each other side; a tie with either is no win', () => {
  assert.equal(T.taskWinner(task(9, 7, 8)), 'agentio');
  assert.equal(T.taskWinner(task(9, 9, 8)), null);
  assert.equal(T.taskWinner(task(5, 6, 6)), null);
  assert.equal(T.taskWinner(task(5, 4, 7)), 'plain');
  assert.equal(T.taskWinner({ agentio: run(3), plain: run(2) }), 'agentio', 'two sides work too (peer against plain)');
});

test('judges: a pair counts for a side only when every model picks it in both orders; any split is a tie', () => {
  const t = T.tallyJudges(agentioBest);
  assert.deepEqual(t['agentio-peer'], 'agentio'); assert.deepEqual(t['peer-plain'], 'peer');
  const split = agentioBest.map((v) => (v.model === 'opus' && v.order === 'ba' && v.pair[1] === 'peer' ? Object.assign({}, v, { winner: 'peer' }) : v));
  assert.equal(T.tallyJudges(split)['agentio-peer'], 'tie');
  assert.deepEqual(T.preference('agentio', [t, t]), { wins: 4, losses: 0, ties: 0 });
});

test('verdict: Agentio wins on 3 of 4 task wins and the judges prefer it; anything less is a loss, with every reason', () => {
  const results = { s: task(9, 7, 8), m: task(10, 6, 7), l: task(8, 5, 5), c: task(10, 10, 10) };
  const judges = { s: agentioBest, m: agentioBest, l: agentioBest, c: agentioBest };
  const win = T.decide(results, judges);
  assert.equal(win.verdict, 'agentio wins'); assert.deepEqual(win.why, []); assert.equal(win.taskWins.agentio, 3); assert.equal(win.tokenRatio.plain, 10);
  const two = T.decide(Object.assign({}, results, { l: task(5, 5, 5) }), judges);
  assert.equal(two.verdict, 'agentio loses'); assert.match(two.why.join(), /more hidden tests on 2 of 4 tasks \(needs 3\)/);
  const plainBest = judged({ 'agentio-peer': 'agentio', 'agentio-plain': 'plain', 'peer-plain': 'plain' });
  const jl = T.decide(results, { s: plainBest, m: plainBest, l: plainBest, c: agentioBest });
  assert.equal(jl.verdict, 'agentio loses'); assert.match(jl.why.join(), /judges do not prefer Agentio/);
  const miss = T.decide({ s: task(9, 7, 8) }, judges); assert.equal(miss.verdict, 'not enough runs'); assert.match(miss.why.join(), /m: no runs/);
  assert.equal(win.peerVsPlain.verdict, 'peer loses', 'the same rule, peer against plain');
});

test('the prompts each side gets: Agentio its flow, peer the task alone, plain the fixed plan-then-TDD text', () => {
  assert.equal(T.sidePrompt('agentio', 'Fix X.'), '/flow Fix X.');
  assert.equal(T.sidePrompt('peer', 'Fix X.'), 'Fix X.');
  const p = T.sidePrompt('plain', 'Fix X.'); assert.match(p, /^Fix X\.\n\nFirst make a short plan/); assert.match(p, /TDD/); assert.match(p, /Do not ask me questions/);
});

test('the stand-in owner: DONE ends the run; any other answer is sent back; an empty answer goes on', () => {
  const pr = T.standInPrompt('Fix X.', 'Which option? 🔴 Need you: answer the page');
  assert.match(pr, /Fix X\./); assert.match(pr, /Which option\?/); assert.match(pr, /DONE/);
  assert.deepEqual(T.parseStandIn('DONE'), { done: true });
  assert.deepEqual(T.parseStandIn('  your picks · Mode: auto \n'), { done: false, reply: 'your picks · Mode: auto' });
  assert.deepEqual(T.parseStandIn(''), { done: false, reply: 'Go on to the end.' });
});

test('judge and catch answers are read from the last JSON object; a run is stopped on the plan limit and retried when broken', () => {
  assert.match(T.judgePrompt('Fix X.', 'rubric', 'diff-x', 'diff-y'), /Attempt X[\s\S]*diff-x[\s\S]*Attempt Y[\s\S]*diff-y/);
  assert.equal(T.parseJudge('thinking... {"winner":"Y","why":"cleaner"}'), 'Y');
  assert.equal(T.parseJudge('{"winner":"tie","why":"same"}'), 'tie');
  assert.equal(T.parseJudge('no json'), null);
  assert.equal(T.judgedWinner('{"winner":"X"}', 'plain', 'agentio'), 'plain'); assert.equal(T.judgedWinner('{"winner":"Y"}', 'plain', 'agentio'), 'agentio');
  assert.equal(T.judgedWinner('{"winner":"tie"}', 'plain', 'agentio'), 'tie');
  assert.equal(T.judgedWinner('crashed', 'plain', 'agentio'), null, 'an unread answer is redone, never counted as a tie');
  assert.match(T.catchPrompt('Total ignores coupons', 'diff'), /Total ignores coupons/);
  assert.equal(T.parseCatch('{"present": true, "why": "x"}'), true); assert.equal(T.parseCatch('{"present": false}'), false); assert.equal(T.parseCatch('?'), null);
  assert.equal(T.outcome({ is_error: true, result: 'Claude AI usage limit reached|1766130000' }), 'limit');
  assert.equal(T.outcome({ is_error: true, result: 'no JSON (exit 1): boom' }), 'broken');
  assert.equal(T.outcome({ is_error: true, timedOut: true, result: 'timed out (exit null): ' }), 'timeout', 'a run killed at its minutes is scored, not stopped');
  assert.equal(T.outcome({ is_error: false, result: 'done', session_id: 's' }), 'ok');
});

test('step value: hidden tests each Agentio step added, from its snapshots', () => {
  assert.deepEqual(T.stepValues([{ phase: 'tests', passed: 0 }, { phase: 'build', passed: 7 }, { phase: 'verify', passed: 7 }, { phase: 'review', passed: 9 }]),
    [{ phase: 'tests', passed: 0, gained: 0 }, { phase: 'build', passed: 7, gained: 7 }, { phase: 'verify', passed: 7, gained: 0 }, { phase: 'review', passed: 9, gained: 2 }]);
});
