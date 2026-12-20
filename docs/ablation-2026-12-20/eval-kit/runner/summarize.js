'use strict';
// node runner/summarize.js <resultsRoot> [dirA,dirB,...]  — a table per task and arm over every run folder (main, rep2, rep3 ...).
const fs = require('fs');
const path = require('path');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..', 'results'));
const dirs = (process.argv[3] ? process.argv[3].split(',') : fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, 'runs')) && /^(main|rep\d+|peer|plat|plat-peer|skills|rev)$/.test(d))).map((d) => path.join(root, d));
const ARMS = ['plain', 'lean', 'leanr', 'agentio'];
const rd = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const rows = {};
for (const d of dirs) {
  const runs = path.join(d, 'runs');
  for (const name of fs.readdirSync(runs)) {
    const m = /^(.*)-(plain|lean|leanr|agentio)$/.exec(name);
    if (!m) continue;
    const run = rd(path.join(runs, name, 'run.json'));
    if (!run) continue;
    const st = rd(path.join(runs, name, 'stress.json'));
    ((rows[m[1]] = rows[m[1]] || {})[m[2]] = rows[m[1]][m[2]] || []).push({ dir: path.basename(d), hidden: run.testsPassed, total: run.testsTotal, stress: st ? st.passed : null, stressTotal: st ? st.total : null, stressMs: st ? st.tests.reduce((n, t) => n + t.ms, 0) : null, tokens: run.tokens, min: run.ms / 60000, timedOut: run.timedOut });
  }
}
const f1 = (x) => (x === null ? '—' : String(Math.round(x * 10) / 10));
const out = ['| task | arm | runs | hidden tests (each run) | stress tests (each run) | stress ms (median) | tokens M (median) | minutes (median) |', '|---|---|---|---|---|---|---|---|'];
for (const id of Object.keys(rows).sort()) for (const arm of ARMS) {
  const r = rows[id][arm];
  if (!r) continue;
  out.push(`| ${id} | ${arm} | ${r.length} | ${r.map((x) => x.hidden + '/' + x.total).join(', ')} | ${r.map((x) => (x.stress === null ? '—' : x.stress + '/' + x.stressTotal)).join(', ')} | ${f1(med(r.filter((x) => x.stressMs !== null).map((x) => x.stressMs)))} | ${f1(med(r.map((x) => x.tokens)) / 1e6)} | ${f1(med(r.map((x) => x.min)))} |`);
}
console.log(out.join('\n'));
