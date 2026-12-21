#!/usr/bin/env node
'use strict';
// The agent's four commands in the new core.  node src/core/cli.js <verb> [...]   (run from the project root)
//   start "<task>" [--issue N] [--approved] [--tier N]   open a task (a card already approved starts in build)
//   tier <files> <risk yes|no> <clear yes|no> [steps]    the task tier from the fixed rules
//   next                                                 interview -> plan -> build -> ship (leaving plan needs approval)
//   status | done | report | send                       report: anonymized numbers to .agentio/report.json and the archive; send: the archive to the telemetry repo
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const S = require('./state'); const log = require('./log'); const { tierFor } = require('./tier'); const R = require('./report');
const RISKY = /^(src\/core\/|src\/guards\/|install\.js$|\.github\/|\.env)/; // the kit's own safety code, CI and env files
/** Files changed in the working tree and branch since it started (git), as { files, risk }; null without git. */
function measure(project) {
  const g = (a) => cp.spawnSync('git', a, { cwd: project, encoding: 'utf8' });
  const d = g(['diff', '--name-only', 'HEAD']); const u = g(['ls-files', '-o', '--exclude-standard']); if (d.status !== 0) return null;
  const files = Array.from(new Set(d.stdout.split('\n').concat(u.stdout.split('\n')).filter((f) => f && !f.startsWith('.agentio/'))));
  return { files: files.length, risk: files.some((f) => RISKY.test(f)) };
}
const yes = (w) => /^(yes|true|high|medium|clear)$/i.test(w) ? true : /^(no|false|low|none|unclear)$/i.test(w) ? false : null;

function main(argv, project) {
  const [verb, ...rest] = argv;
  const flag = (name) => { const i = rest.indexOf(name); return i < 0 ? undefined : rest.splice(i, 2)[1]; };
  const bare = (name) => { const i = rest.indexOf(name); if (i < 0) return false; rest.splice(i, 1); return true; };
  if (verb === 'start') {
    const issue = flag('--issue'); const tier = flag('--tier'); const approved = bare('--approved') || issue !== undefined;
    const s = S.start(project, rest.join(' '), { issue: issue === undefined ? undefined : Number(issue), tier: tier === undefined ? undefined : Number(tier), approved });
    log.event(project, 'start', { tier: s.tier, issue: s.issue, approved: s.approved });
    return S.line(s);
  }
  if (verb === 'tier') {
    const [files, risk, clear, steps] = rest; const r = yes(risk); const c = yes(clear);
    if (r === null || c === null) throw new Error('usage: tier <files> <risk yes|no> <clear yes|no> [steps]');
    const t = tierFor({ files: Number(files), risk: r, clear: c, steps: steps === undefined ? undefined : Number(steps) });
    return 'Task tier ' + t.tier + ': ' + t.why;
  }
  if (verb === 'next') {
    const before = S.read(project); const m = before && before.phase === 'build' ? measure(project) : null; // the tier is measured, never taken from the agent's word
    const s = S.next(project); log.event(project, 'phase', { phase: s.phase });
    if (m) { const t = tierFor({ files: m.files, risk: m.risk, clear: true }); if (s.tier === undefined || t.tier > s.tier) { const was = s.tier; s.tier = t.tier; S.write(project, s); log.event(project, 'tier_grew', { from: was, to: t.tier }); return S.line(s) + '\nTier ' + (was === undefined ? 'measured' : 'grew from ' + was + ' to') + ' ' + t.tier + ' (' + t.why + '): run the review roles for tier ' + t.tier + '.'; } }
    return S.line(s);
  }
  if (verb === 'report') {
    const f = path.join(project, '.agentio', 'log.jsonl'); const r = R.summarize(R.parse(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''));
    fs.mkdirSync(path.join(project, '.agentio'), { recursive: true }); fs.writeFileSync(path.join(project, '.agentio', 'report.json'), JSON.stringify(r, null, 2) + '\n');
    fs.appendFileSync(path.join(project, '.agentio', 'reports.jsonl'), JSON.stringify(Object.assign({ at: new Date().toISOString() }, r)) + '\n'); // the local archive, sent to the private repo later (issue 157)
    return JSON.stringify(r);
  }
  if (verb === 'send') return require('./send').send(project).line;
  if (verb === 'status') return S.line(S.read(project)) || 'No task open.';
  if (verb === 'done') { const s = S.done(project); if (s) log.event(project, 'done', { task: s.task, tier: s.tier, issue: s.issue, minutes: s.startedAt ? Math.round((Date.now() - Date.parse(s.startedAt)) / 60000) : undefined }); return s ? 'Done: ' + s.task : 'No task open.'; }
  throw new Error('usage: start | tier | next | status | done | report | send');
}

if (require.main === module) {
  try { console.log(main(process.argv.slice(2), process.cwd())); } catch (e) { console.error(e.message); process.exit(1); }
}
module.exports = { main };
