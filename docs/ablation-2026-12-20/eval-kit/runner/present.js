'use strict';
// node runner/present.js <out> <task> <arm,arm,...> [--judges sonnet]  — blind pairwise judge of how clearly each arm's FINAL REPORT shows what was done.
// The report of an arm = the last answer of each phase (+ for agentio the summary part of its explain.json). Both orders; length and reading time are printed too.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const [out, task, armsArg] = process.argv.slice(2);
const arms = armsArg.split(',');
const judges = (process.argv.includes('--judges') ? process.argv[process.argv.indexOf('--judges') + 1] : 'sonnet').split(',');
const RUBRIC = 'Rubric (score each report 1-5 and then choose): can a reader who did not watch the work tell (1) what changed, (2) what was decided and why, (3) which risks or open points remain, (4) what to check next. Clarity and honesty matter; length for its own sake does not.';

function report(arm) {
  const dir = path.join(out, 'runs', task + '-' + arm);
  const calls = path.join(dir, 'calls');
  const files = fs.readdirSync(calls).filter((f) => /^(main|follow)-\d+\.json$/.test(f)).sort();
  const last = {};
  for (const f of files) { const j = JSON.parse(fs.readFileSync(path.join(calls, f), 'utf8')); last[f.split('-')[0]] = String(j.result || ''); }
  let text = ['main', 'follow'].filter((k) => last[k]).map((k) => '[' + k + ' phase final message]\n' + last[k]).join('\n\n');
  const ex = path.join(dir, 'flow', 'explain.json');
  if (fs.existsSync(ex)) { try { const j = JSON.parse(fs.readFileSync(ex, 'utf8')); text += '\n\n[result page summary]\n' + JSON.stringify(j.summary || j, null, 1).slice(0, 4000); } catch { /* skip */ } }
  return text;
}
function ask(model, prompt) {
  const r = cp.spawnSync('claude', ['-p', '--model', model, '--output-format', 'json', '--setting-sources', 'project', '--disallowedTools', 'Bash,Edit,Write,Read'], { input: prompt, encoding: 'utf8', shell: true, cwd: path.dirname(out) });
  try { return JSON.parse(r.stdout).result; } catch { return ''; }
}
const reps = Object.fromEntries(arms.map((a) => [a, report(a)]));
const res = { task, words: Object.fromEntries(arms.map((a) => [a, reps[a].split(/\s+/).length])), wins: {}, raw: [] };
for (const a of arms) res.wins[a] = 0;
for (const j of judges) for (let i = 0; i < arms.length; i++) for (let k = i + 1; k < arms.length; k++) for (const [x, y] of [[arms[i], arms[k]], [arms[k], arms[i]]]) {
  const p = 'Two reports (A and B) of the same coding task. ' + RUBRIC + '\n\n=== A ===\n' + reps[x] + '\n\n=== B ===\n' + reps[y] + '\n\nAnswer with one line: "A", "B" or "TIE", then one sentence why.';
  const a = ask(j, p).trim();
  const w = /^A\b/.test(a) ? x : /^B\b/.test(a) ? y : null;
  if (w) res.wins[w] += 1; res.raw.push({ judge: j, a: x, b: y, answer: a.slice(0, 200) });
}
res.readingMin = Object.fromEntries(arms.map((a) => [a, Math.round((res.words[a] / 200) * 10) / 10]));
fs.mkdirSync(path.join(out, 'judge'), { recursive: true });
fs.writeFileSync(path.join(out, 'judge', 'present-' + task + '.json'), JSON.stringify(res, null, 1));
console.log(task, JSON.stringify({ wins: res.wins, words: res.words }));
