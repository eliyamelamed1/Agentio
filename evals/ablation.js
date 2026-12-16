'use strict';
// The cut rule of the ablation eval (evals/ablation.md): pure, so it can be tested on made-up scores. Nothing here runs a model.
//   decide(spec, results)  results: { <case id>: { A: [{ score, criticalFound, cost }], B: [...] } } -> { cut, why: [reasons not to cut] }
const mean = (a) => (a.length ? a.reduce((n, x) => n + x, 0) / a.length : 0);
const sum = (a) => a.reduce((n, x) => n + x, 0);
function decide(spec, results) {
  const why = []; const need = spec.runsPerSide || 3; const cost = { A: [], B: [] };
  for (const [id, r] of Object.entries(results || {})) {
    if (!r.A || !r.B || r.A.length < need || r.B.length < need) { why.push(id + ': needs ' + need + ' runs per side'); continue; }
    if (mean(r.B.map((x) => x.score)) < mean(r.A.map((x) => x.score))) why.push(id + ': B scores below A');
    if (sum(r.B.map((x) => x.criticalFound || 0)) < sum(r.A.map((x) => x.criticalFound || 0))) why.push(id + ': B missed a critical finding that A found');
    for (const k of ['A', 'B']) cost[k].push(...r[k].map((x) => x.cost));
  }
  if (!Object.keys(results || {}).length) why.push('no results');
  else if (!(mean(cost.B) < mean(cost.A))) why.push('B is not cheaper');
  return { cut: why.length === 0, why };
}
module.exports = { decide, mean, sum };
