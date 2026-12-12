'use strict';
// The result page's stamp: build-page.js explain writes <meta name="flow-result" content="<sha256>"> of what the flow recorded when the
// page was built (extra files, unlocks, parked points, the decision record, an open review, the verified tree, what was done past a rule). The approval of the
// result (flow-turn.js) and the explain gate (flow-state.js) take it again and refuse a page whose stamp differs: the user would approve
// a page that does not show what the flow recorded since. A page with no stamp at all (built by hand in a test, or by a chat pack
// without the hooks) is not judged here; explain.html is written by build-page.js only (flow-guard).
const fs = require('fs');
const crypto = require('crypto');
const L = require('./flow-lib');

const META = 'flow-result';
const STALE = 'the result page is older than what the flow recorded since: rebuild it (PAGE explain)';
const list = (v) => (Array.isArray(v) ? v : []);
/** The stamp of a flow state, as the page builder and the approval both compute it. dir: the supervisor's verdicts and runs count too
 *  (flow-supervisor.js list, from the hooks' authors log). */
function of(state, dir) {
  const s = state || {}; const sup = dir ? require('./flow-supervisor').list(dir).map((x) => [x.kind, x.what, x.verdict, x.why]) : [];
  const parts = [list(s.extras).map((x) => [x.file, x.why, x.task]), list(s.unlocks).map((x) => [x.test, x.why, x.task, x.sha]), list(s.parked).map((x) => [x.what, x.why, x.task || null]),
    s.decision ? s.decision.file || ['none', s.decision.none] : null, !!s.reviewOpen, s.verifiedTree || null].concat(sup.length ? [sup, list(s.settled).length, list(s.superReplans).length] : [])
    .concat(list(s.loosened).length ? [['loosened', list(s.loosened).map((x) => [x.kind, x.what, x.detail, x.at])]] : []); // what was done past a rule (flow-loose.js)
  return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
/** The stamp the page in .flow/explain.html carries, or null when it has none. */
function onPage(dir) {
  try { return (new RegExp('<meta name="' + META + '" content="([0-9a-f]{64})">').exec(fs.readFileSync(L.flowDir(dir) + '/explain.html', 'utf8')) || [])[1] || null; } catch (e) { return null; }
}
/** Why the page cannot be approved (its stamp differs from the state's now; or, the loose way, a file changed after the review had no
 *  full run since: flow-loose-review.js lateWhy), or null. */
function stale(dir, state) { const p = onPage(dir); return p && p !== of(state, dir) ? STALE : require('./flow-loose-review').lateWhy(dir, state); }
module.exports = { of, onPage, stale, META, STALE };
