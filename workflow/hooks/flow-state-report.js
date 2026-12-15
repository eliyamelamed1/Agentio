'use strict';
// The verbs of flow-state.js that report on the project's records, with or without a flow open: stats [--rewrite | --value] [--json],
// timeline --history [--json], mutate <file>, report [send]. Moved here from flow-state.js, which calls run() at the same point as before.
const L = require('./flow-lib'); const S = require('./flow-seal'); const T = require('./flow-timeline'); const ST = require('./flow-stats');
/** Runs the verb when it is one of these (each one ends the process); returns when it is not. c: flow-state.js's own values. */
function run(c) {
  const { verb, rest, dir, root, state, where, fail } = c;
  // The project's flow stats and the last flows' timelines: read-only, with or without a flow open.
  if (verb === 'stats' && rest[0] === '--rewrite') {
    if (!state || !state.statsFile || !['retro', 'explain'].includes(state.phase)) fail('stats --rewrite is for the retro and explain phases of a flow that has its record.');
    const sf = ST.write(dir, root, state); S.accept(dir, [sf]); L.writeState(dir, state); process.stdout.write(where + 'Rewrote ' + sf + ' from the timeline.\n'); process.exit(0);
  }
  if (verb === 'stats' && rest[0] === '--value') { const v = ST.verified(dir); const r = ST.valueReport(v.recs); process.stdout.write(where + (rest.includes('--json') ? JSON.stringify(r, null, 1) : ST.valueText(r)) + '\n'); process.exit(0); }
  if (verb === 'stats') { const v = ST.verified(dir); const a = Object.assign(ST.aggregate(v.recs), { notCounted: v.skipped }); process.stdout.write(where + (rest.includes('--json') ? JSON.stringify(a, null, 1) : ST.text(a) + (v.skipped.length ? '\nNot counted: ' + v.skipped.map((x) => x.file + ' (' + x.why + ')').join(', ') : '')) + '\n'); process.exit(0); }
  if (verb === 'timeline' && rest.includes('--history')) { const h = T.history(dir); process.stdout.write(where + (rest.includes('--json') ? JSON.stringify(h, null, 1) : h.map((s, i) => '#' + (i + 1) + ' ' + s.type + ' · ' + s.started + '\n' + T.table(s)).join('\n\n') || 'No earlier flows recorded.') + '\n'); process.exit(0); }
  if (verb === 'mutate') { const r = require('./flow-mutate').mutate(dir, rest[0]); process.stdout.write(where + r.line + '\n'); process.exit(r.code); }
  // Reporting (flow-report.js): its state, the account, what is sent and what waits; "send" retries the last closed flow's copy. Only
  // the user switches reporting and sends older records (their typed "flow report ..."); no verb here does.
  if (verb === 'report') {
    const RPT = require('./flow-report');
    if (rest[0] === 'send') { const r = RPT.retry(dir); process.stdout.write(where + r.line + '\n'); process.exit(r.ok ? 0 : 1); }
    if (rest.length) fail('usage: report | report send (a retry of the last closed flow\'s copy)');
    process.stdout.write(where + RPT.status(dir) + '\n'); process.exit(0);
  }
}
module.exports = { run };
