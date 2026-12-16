'use strict';
// The user's typed messages that change only reporting or the record, never a stop (flow-turn.js calls both, at the same points
// as before): "flow report on|numbers|off|send", "flow page <mark>[: words]" and Claude Code's own "/compact". Moved here from flow-turn.js.
const L = require('./flow-lib'); const H = require('./flow-home'); const T = require('./flow-timeline'); const RPT = require('./flow-report'); const C = require('./flow-compact');
const R = L.guard('receipts');
/** Which of them the message is: { pageMark, report, compact }. The reporting switch's own line (and its receipt) goes to got. */
function typedKinds(input, typed, root, homeRepo, got) {
  // "flow report on|numbers|off|send": reporting, per machine (flow-report.js). Never an approval, an answer, a reopen or a pause.
  // "flow page clear|long|unclear|missing[: words]" (a page mark, any message of that form) takes the same path: it changes only the record.
  const pageMark = RPT.PAGE.test(typed);
  const report = RPT.TYPED.test(typed) || pageMark;
  // "/compact" (Claude Code's own command, only the user can type it): never an approval, an answer, a reopen or a plan change.
  const compact = C.TYPED.test(typed);
  { const w = RPT.typed(input, typed, homeRepo ? H.projects(homeRepo) : [root], (what) => got.push(R.record(root, input, what))); if (w) got.push(w); }
  return { pageMark, report, compact };
}
/** The user's page mark: kept in the timeline for the page of the stop its flow is at (the record reads it), and said in one line.
 *  In a home it names its project when several flows wait; with no flow open there is no page, so it is not kept. */
function markLine(c) {
  const { input, typed, root, homeRepo, openDirs, pick, nameOf, waits } = c; // flow-turn.js turn(): the message and its helpers
  const m = RPT.markOf(typed);
  if (require('./flow-witness').scheduled(input.session_id)) return '[flow] Page mark not kept: this session scheduled a prompt, so it cannot be told from the user\'s own message. Say so in one line.';
  if (!m.mark) return '[flow] Not kept: "' + (m.word || 'flow page') + '" is not a page mark. The four: flow page clear, long, unclear or missing, then ": " and the user\'s own words if they like. Nothing changed. Say so in one line.';
  let d = null;
  if (m.project) {
    d = homeRepo ? pick(m.project) : m.project.toLowerCase() === nameOf(root).toLowerCase() ? root : null;
    if (!d) return '[flow] Page mark not kept: no project "' + m.project + '"' + (homeRepo ? ' (projects: ' + ['home'].concat(H.names(homeRepo)).join(', ') + ')' : '') + '. Say so in one line.';
  } else if (homeRepo) {
    const w = openDirs.filter((x) => waits(L.readState(x)));
    if (w.length > 1) return '[flow] The page mark was not kept: ' + w.map(nameOf).join(', ') + ' wait for the user and the mark names no project. The user types it again with the name: flow page <name> long: <words> (e.g. "flow page ' + nameOf(w[0]) + ' long"). Say so in one line.';
    d = w.length ? w[0] : H.activeProject(homeRepo, input.cwd);
    if (!d) return '[flow] The page mark was not kept: flows are open in ' + openDirs.map(nameOf).join(', ') + ' and the mark names no project. The user types it again with the name: flow page <name> long: <words>. Say so in one line.';
  } else d = root;
  const s = L.readState(d);
  if (!s || s.corrupt || !s.active) return '[flow] Page mark not kept: no flow is open' + (homeRepo ? ' in ' + nameOf(d) : '') + ', so there is no page to mark. It is not a task. Say so in one line.';
  const page = T.pageOf(s);
  if (!T.add(d, { k: 'mark', page, mark: m.mark, words: m.words })) return '[flow] Page mark not kept: the record could not be written. Say so in one line.';
  return '[flow] Kept in the record: the ' + page + ' page' + (homeRepo ? ' of ' + nameOf(d) : '') + ' is marked "' + m.mark + '"' + (m.words ? ', with the user\'s words' : '') + '. A mark approves, answers and changes nothing else' + (page === 'result' && L.stopWaiting(s) ? '; the flow closes only on the user\'s ok' : '') + '. Say so in one line, then go on where you were.';
}
module.exports = { typedKinds, markLine };
