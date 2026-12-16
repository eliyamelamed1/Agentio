'use strict';
// The verdict rule of the flow-against-a-plain-prompt eval (evals/compare.md): pure, so it is tested on made-up scores. Nothing here runs a model.
//   decide(spec, results)  results: { <task id>: { A: [run], B: [run] } }, run: { score, testsPassed, testsTotal, tokens, ms, lines }
//   -> { verdict, flowWins, why: [reasons], wins, losses, ties, tests: { A, B }, tokenRatio, close, perTask: [...] }
//   node src/evals/compare.js <results.json> [--spec <spec.json>]  prints that object; exit 0 either way, 2 on a bad file
// A is the flow, B the plain prompt. Several runs of a side on a task are averaged (a second round adds runs; it never replaces them).
const fs = require('fs'); const path = require('path');
const { mean, sum } = require('./ablation.js');
const SIDES = ['A', 'B'];

/** One task's two sides, averaged: the score gap (A minus B) and the hidden tests each side passed. */
function task(id, r, need) {
  if (!r || !r.A || !r.B || r.A.length < need || r.B.length < need) return { id, missing: true };
  const avg = (k, f) => mean(r[k].map(f));
  const t = { id, score: {}, passed: {}, total: {}, tokens: {}, ms: {}, lines: {} };
  for (const k of SIDES) {
    t.score[k] = avg(k, (x) => x.score); t.passed[k] = avg(k, (x) => x.testsPassed || 0); t.total[k] = avg(k, (x) => x.testsTotal || 0);
    t.tokens[k] = avg(k, (x) => x.tokens || 0); t.ms[k] = avg(k, (x) => x.ms || 0); t.lines[k] = avg(k, (x) => x.lines || 0);
  }
  t.gap = t.score.A - t.score.B; t.winner = t.gap > 0 ? 'A' : t.gap < 0 ? 'B' : 'tie';
  return t;
}

/** The fixed rule: the flow wins when it scores higher on at least `winsNeeded` tasks and passes at least as many hidden tests. */
function verdictOf(tasks, rule) {
  const wins = tasks.filter((t) => t.winner === 'A').length;
  const tests = Object.fromEntries(SIDES.map((k) => [k, sum(tasks.map((t) => t.passed[k]))]));
  return { wins, tests, flowWins: wins >= rule.winsNeeded && tests.A >= tests.B };
}

function decide(spec, results) {
  const need = spec.runsPerSide || 1; const rule = spec.rule || { winsNeeded: 3 }; const ids = Object.keys(spec.tasks || results || {});
  const all = ids.map((id) => task(id, (results || {})[id], need)); const why = [];
  for (const t of all.filter((x) => x.missing)) why.push(t.id + ': needs ' + need + ' run(s) per side');
  if (why.length || !all.length) return { verdict: 'not enough runs', flowWins: false, why: why.length ? why : ['no tasks'], close: false, perTask: all };
  const v = verdictOf(all, rule);
  if (v.wins < rule.winsNeeded) why.push('the flow scores higher on ' + v.wins + ' of ' + all.length + ' tasks (needs ' + rule.winsNeeded + ')');
  if (v.tests.A < v.tests.B) why.push('the flow passes fewer hidden tests (' + v.tests.A + ' against ' + v.tests.B + ')');
  // Close: one task decided by a point or less (a tie included) that, going the other way, flips the verdict. Then a second round runs.
  const close = all.some((t) => Math.abs(t.gap) <= 1 && verdictOf(all.map((x) => (x === t ? Object.assign({}, x, { winner: t.winner === 'A' ? 'B' : 'A' }) : x)), rule).flowWins !== v.flowWins);
  const tok = Object.fromEntries(SIDES.map((k) => [k, sum(all.map((t) => t.tokens[k]))]));
  const tokenRatio = tok.B ? Math.round((tok.A / tok.B) * 10) / 10 : null;
  return { verdict: v.flowWins ? 'flow wins' : 'flow does not win', flowWins: v.flowWins, why, wins: v.wins, losses: all.filter((t) => t.winner === 'B').length,
    ties: all.filter((t) => t.winner === 'tie').length, tests: v.tests, tokens: tok, tokenRatio, close, perTask: all };
}

module.exports = { decide };

if (require.main === module) {
  const argv = process.argv.slice(2); const at = argv.indexOf('--spec');
  const specFile = at >= 0 ? argv[at + 1] : path.join(__dirname, 'compare-spec.json'); const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--spec');
  if (!file) { console.error('usage: node src/evals/compare.js <results.json> [--spec <spec.json>]'); process.exit(2); }
  let spec; let results;
  try { spec = JSON.parse(fs.readFileSync(specFile, 'utf8')); results = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('compare: ' + e.message); process.exit(2); }
  console.log(JSON.stringify(decide(spec, results.results || results), null, 2));
}
