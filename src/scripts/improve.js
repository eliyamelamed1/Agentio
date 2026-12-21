#!/usr/bin/env node
'use strict';
// The weekly improver (issue 158): propose-only. Fixed rules over the numbers of `node src/core/cli.js report`; never edits the kit,
// never opens anything. Each proposal states what it predicts and how it will be checked, and nothing is proposed under MIN tasks.
//   node src/scripts/improve.js [project dir ...]      default: this folder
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
module.exports = { propose, run, MIN };
if (require.main === module) console.log(run(process.argv.slice(2).length ? process.argv.slice(2).map((x) => path.resolve(x)) : [process.cwd()]));
