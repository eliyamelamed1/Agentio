#!/usr/bin/env node
'use strict';
// The weekly improver (issue 158): propose-only. Fixed rules over the numbers of `node src/core/cli.js report`; never edits the kit,
// never opens anything. Each proposal states what it predicts and how it will be checked, and nothing is proposed under MIN tasks.
//   node src/scripts/improve.js [project dir ...]      default: this folder
//   node src/scripts/improve.js --archive <dir>        every project's archive in a clone of the telemetry repo (reports/*.jsonl): the
//                                                      latest report of each, summed, then the same rules over all projects (issue 93)
const fs = require('fs'); const path = require('path');
const R = require(path.join(__dirname, '..', 'core', 'report.js'));
const MIN = 8; const GREW_SHARE = 0.3; const BLOCKS_PER_TASK = 1;
const pct = (x) => Math.round(x * 100) + '%';
/** [{ rule, title, predicts, check }] from one report ({ tasks, byTier, medianMinutes, blocks, tierGrew }). */
function propose(r) {
  const out = []; if (!r || r.tasks < MIN) return out;
  if (r.tierGrew / r.tasks > GREW_SHARE) out.push({ rule: 'tier-grew', title: 'Tier 0 and 1 are decided too low: raise the file threshold or ask "is it clear" harder at start',
    predicts: 'fewer tasks grow a tier at ship (now ' + pct(r.tierGrew / r.tasks) + ' of ' + r.tasks + ')', check: 'tierGrew share under ' + pct(GREW_SHARE) + ' over the next ' + MIN + ' tasks' });
  if (r.blocks / r.tasks > BLOCKS_PER_TASK) out.push({ rule: 'blocks', title: 'The safety hook blocks more than once per task: read the blocked rules in .agentio/log.jsonl and narrow the one that guesses',
    predicts: 'fewer blocks per task (now ' + (r.blocks / r.tasks).toFixed(1) + ')', check: 'blocks per task under ' + BLOCKS_PER_TASK + ' over the next ' + MIN + ' tasks' });
  const t2 = (r.byTier || {})['2'] || 0; if (t2 / r.tasks > 0.5) out.push({ rule: 'tier-2-share', title: 'More than half of the tasks are tier 2: split work smaller, or the tier-2 rules are too wide',
    predicts: 'a lower tier-2 share (now ' + pct(t2 / r.tasks) + ')', check: 'tier-2 share under 50% over the next ' + MIN + ' tasks' });
  return out;
}
const text = (p) => 'Proposal: ' + p.title + '\n  Predicts: ' + p.predicts + '\n  Check: ' + p.check;
function run(dirs) {
  const lines = [];
  for (const d of dirs) {
    const f = path.join(d, '.agentio', 'log.jsonl'); let r = null;
    try { r = R.summarize(R.parse(fs.readFileSync(f, 'utf8'))); } catch (e) { lines.push(d + ': no log yet'); continue; }
    const ps = propose(r); lines.push(d + ': ' + r.tasks + ' tasks' + (r.tasks < MIN ? ' (under ' + MIN + ': no proposal)' : ps.length ? '' : ': nothing to propose')); lines.push(...ps.map(text));
  }
  return lines.join('\n');
}
/** The latest report of each archive file in dir, summed into one report over all projects. */
function combine(dir) {
  const sum = { tasks: 0, byTier: {}, medianMinutes: null, blocks: 0, tierGrew: 0, projects: 0 };
  let files = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch (e) { return sum; }
  for (const f of files) {
    const last = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).pop(); let r; try { r = JSON.parse(last); } catch (e) { continue; }
    sum.projects++; sum.tasks += r.tasks || 0; sum.blocks += r.blocks || 0; sum.tierGrew += r.tierGrew || 0;
    for (const [k, n] of Object.entries(r.byTier || {})) sum.byTier[k] = (sum.byTier[k] || 0) + n;
  }
  return sum;
}
function runArchive(dir) { const r = combine(dir); const ps = propose(r); return [r.projects + ' projects, ' + r.tasks + ' tasks' + (r.tasks < MIN ? ' (under ' + MIN + ': no proposal)' : ps.length ? '' : ': nothing to propose')].concat(ps.map(text)).join('\n'); }
module.exports = { propose, run, combine, runArchive, MIN };
if (require.main === module) { const a = process.argv.slice(2); const i = a.indexOf('--archive'); console.log(i >= 0 ? runArchive(path.resolve(a[i + 1] || '.')) : run(a.length ? a.map((x) => path.resolve(x)) : [process.cwd()])); }
