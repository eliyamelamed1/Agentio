'use strict';
// The verbs of flow-state.js that report on the project's records, with or without a flow open: stats [--rewrite | --value] [--json],
// timeline --history [--json], mutate <file>, report [send]; and, of an open flow only: timeline [--json], hash, plan-diff, test-changes, waves. Moved here from
// flow-state.js, which calls run() and open() at the same points as before. c: flow-state.js's own values; c.out writes the answer and
// c.exit ends the command (flow-state.js main: the process's own when run as a command).
const L = require('./flow-lib'); const S = require('./flow-seal'); const T = require('./flow-timeline'); const ST = require('./flow-stats');
/** Runs the verb when it is one of these (each one ends the command); returns when it is not. */
function run(c) {
  const { verb, rest, dir, root, state, where, fail, out, exit } = c;
  // The project's flow stats and the last flows' timelines: read-only, with or without a flow open.
  if (verb === 'stats' && rest[0] === '--rewrite') {
    if (!state || !state.statsFile || !['retro', 'explain'].includes(state.phase)) fail('stats --rewrite is for the retro and explain phases of a flow that has its record.');
    const sf = ST.write(dir, root, state); S.accept(dir, [sf]); L.writeState(dir, state); out(where + 'Rewrote ' + sf + ' from the timeline.\n'); exit(0);
  }
  if (verb === 'stats' && rest[0] === '--value') { const v = ST.verified(dir); const r = ST.valueReport(v.recs); out(where + (rest.includes('--json') ? JSON.stringify(r, null, 1) : ST.valueText(r)) + '\n'); exit(0); }
  if (verb === 'stats') { const v = ST.verified(dir); const a = Object.assign(ST.aggregate(v.recs), { notCounted: v.skipped }); out(where + (rest.includes('--json') ? JSON.stringify(a, null, 1) : ST.text(a) + (v.skipped.length ? '\nNot counted: ' + v.skipped.map((x) => x.file + ' (' + x.why + ')').join(', ') : '')) + '\n'); exit(0); }
  if (verb === 'timeline' && rest.includes('--history')) { const h = T.history(dir); out(where + (rest.includes('--json') ? JSON.stringify(h, null, 1) : h.map((s, i) => '#' + (i + 1) + ' ' + s.type + ' · ' + s.started + '\n' + T.table(s)).join('\n\n') || 'No earlier flows recorded.') + '\n'); exit(0); }
  if (verb === 'mutate') { const r = require('./flow-mutate').mutate(dir, rest[0]); out(where + r.line + '\n'); exit(r.code); }
  // Reporting (flow-report.js): its state, the account, what is sent and what waits; "send" retries the last closed flow's copy. Only
  // the user switches reporting and sends older records (their typed "flow report ..."); no verb here does.
  if (verb === 'report') {
    const RPT = require('./flow-report');
    if (rest[0] === 'send') { const r = RPT.retry(dir); out(where + r.line + '\n'); exit(r.ok ? 0 : 1); }
    if (rest.length) fail('usage: report | report send (a retry of the last closed flow\'s copy)');
    out(where + RPT.status(dir) + '\n'); exit(0);
  }
}
/** The read-only verbs of an open flow; returns when the verb is none of them. */
function open(c) {
  const { verb, rest, dir, state, where, out, exit } = c; const IND = L.guard('independence');
  if (verb === 'timeline') { const sm = T.summarize(T.read(dir), Date.now(), T.authors(dir)); out(where + (rest.includes('--json') ? JSON.stringify(sm, null, 1) : T.table(sm)) + '\n'); exit(0); }
  // The hashes a reviewer signs (team/INDEPENDENCE.md): the plan files, and the project tree as verify sees it.
  if (verb === 'hash') { out(where + 'plan ' + IND.hashOf(dir, 'plan') + '\n' + (state.type !== 'research' ? 'code ' : 'result ') + IND.hashOf(dir, 'code') + '\n' + (state.card ? 'page ' + IND.hashOf(dir, 'page') + '\n' : '')); exit(0); }
  // The critic of a changed plan gets what changed since the version a critic last signed; it still signs the whole plan's hash.
  if (verb === 'plan-diff') { out(where + IND.planDiff(dir).text + '\n'); exit(0); }
  // The waves of the approved plan (parts/plan-rules.js waves): which tasks the lead builds side by side, one builder and worktree each.
  if (verb === 'waves') {
    let plan; try { plan = JSON.parse(require('fs').readFileSync(dir + '/.flow/plan.json', 'utf8')); } catch (e) { out(where + '.flow/plan.json is missing or not JSON: no waves.\n'); exit(1); }
    const w = require(require('path').join(__dirname, '..', 'skills', 'flow', 'parts', 'plan-rules.js')).waves(plan.tasks);
    if (w.problems.length) { out(where + 'No waves: ' + w.problems.join('; ') + '\n'); exit(1); }
    out(where + w.waves.map((x, i) => 'Wave ' + (i + 1) + ': ' + x.join(', ') + (x.length > 1 ? ' (side by side: one builder and worktree each)' : '')).join('\n') + '\nThen: STATE verify, one check of all the pieces together.\n'); exit(0);
  }
  // The test lines this flow removed or changed, from git (flow-test-changes.js): what a reviewer must account for.
  if (verb === 'test-changes') { out(where + require('./flow-test-changes').write(dir, state)); exit(0); }
}
module.exports = { run, open };
