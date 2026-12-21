#!/usr/bin/env node
'use strict';
// The agent's four commands in the new core.  node src/core/cli.js <verb> [...]   (run from the project root)
//   start "<task>" [--issue N] [--approved] [--tier N]   open a task (a card already approved starts in build)
//   tier <files> <risk yes|no> <clear yes|no> [steps]    the task tier from the fixed rules
//   next                                                 interview -> plan -> build -> ship (leaving plan needs approval)
//   status | done
const S = require('./state'); const log = require('./log'); const { tierFor } = require('./tier');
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
  if (verb === 'next') { const s = S.next(project); log.event(project, 'phase', { phase: s.phase }); return S.line(s); }
  if (verb === 'status') return S.line(S.read(project)) || 'No task open.';
  if (verb === 'done') { const s = S.done(project); if (s) log.event(project, 'done', { task: s.task, tier: s.tier, issue: s.issue, minutes: s.startedAt ? Math.round((Date.now() - Date.parse(s.startedAt)) / 60000) : undefined }); return s ? 'Done: ' + s.task : 'No task open.'; }
  throw new Error('usage: start | tier | next | status | done');
}

if (require.main === module) {
  try { console.log(main(process.argv.slice(2), process.cwd())); } catch (e) { console.error(e.message); process.exit(1); }
}
module.exports = { main };
