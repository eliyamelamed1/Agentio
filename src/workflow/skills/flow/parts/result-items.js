'use strict';
// The result page's system items, moved out of build-page.js (T7): the parts of the explain page the system checks, assembled from the
// explain.json data and the page context (the flow state, the supervisor's verdicts, what was done past a rule, the unlocked tests ...).
//   itemsOf(data, ctx) -> { note, X, noteLine, itemsLine }
//     note / X               the leading note and the items (past a rule, supervisor, needs you, extras, unlocks, the review, the summary,
//                            the changes, the record, the lesson), exactly as the hooks and their tests read them
//     noteLine / itemsLine   the two data lines `var NOTE=...;` and `var X=[...];` the result page writes into its own data script
//   ctx = { flow?, unlockChanges?, supervisor?, past?, pastHeading? } (what build-page.js render() took for the explain page)
const EXTRAS_HEADING = 'Extra files I changed (not in the plan you approved)';
const UNLOCKS_HEADING = 'Tests I fixed after they were locked (a second agent approved each)';
const UNLOCKS_MINE = 'Tests I fixed after they were locked (old and new lines)';
const PARKED_HEADING = 'Needs you (I finished everything else first)';
const SUPERVISOR_HEADING = 'What the supervisor decided in your place (and what it refused)';
// plain text for the html inside the items: the old builder's escaping (quotes and angle brackets, not the apostrophe)
const escText = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const chips = (list) => (list ? '<div class="mock">' + list.map((c) => (c === '→' ? '<b>→</b>' : '<span class="mb' + (c.warn ? ' am' : '') + '">' + escText(c.t) + '</span>')).join('') + '</div>' : undefined);
const bars = (list) => (Array.isArray(list) ? '<span class="mini">' + list.slice(0, 5).map((b) => '<i' + (b === 'warn' ? ' class="am"' : '') + '></i>').join('') + '</span>' : undefined);
function pageItem(it, extra) {
  return Object.assign({ id: it.id, map: it.map, title: it.title, why: it.why, today: it.today, todayEnd: it.todayEnd, how: it.how, after: it.after, afterEnd: it.afterEnd, proof: it.proof || [], check: it.check || '', watch: it.watch || [], test: it.test, code: it.code, todayPic: chips(it.todayPic), afterPic: chips(it.afterPic), howPic: chips(it.howPic), tail: it.tail || (it.files ? (it.files.length > 1 ? 'Files: ' : 'File: ') + it.files.join(' · ') : '') }, extra);
}
/** The record item of the explain page: acceptance proof, the approvals' receipts, what was not verified, the decision kept. */
function recordItem(d, flow) {
  const acc = (d.acceptance || []).map((x) => [x.item, x.proven ? 1 : 0, x.how]); const proven = acc.filter((x) => x[1]).length;
  const dec = flow.decision ? (flow.decision.file ? 'Decision kept: ' + flow.decision.file : 'No decision recorded: ' + flow.decision.none) : flow.state ? 'No decision recorded yet.' : '';
  const rc = flow.receipts;
  return { id: 'rec', map: 'Record', tag: 'RECORD', special: 'rec', title: 'Record: ' + [acc.length ? proven + ' of ' + acc.length + ' acceptance lines proven' : null, rc ? rc.length + ' approval' + (rc.length === 1 ? '' : 's') : null].filter(Boolean).join(' · ').replace(/^$/, 'what was approved and proven'),
    // No flow state (a chat): no approvals block at all; acceptance and "not verified" still show.
    accLabel: acc.length ? 'Acceptance: ' + proven + ' of ' + acc.length + ' proven' : '', acc, rc: flow.state ? rc || [] : null, rcNone: rc ? (rc.length ? '' : 'No approvals in this flow yet.') : 'No approvals could be read for this flow.',
    rpt: flow.report || null, // the reporting panel (flow-report.js panel): on or off, the copy as posted, or what was sent
    pace: flow.pace ? flow.pace.line : '', paceQ: flow.pace ? flow.pace.quality : '', paceList: flow.pace ? flow.pace.changes : [], paceNone: flow.pace && flow.pace.none ? 'No pace record: ' + flow.pace.none : '',
    improve: Array.isArray(d.improve) ? d.improve : [], improveNone: d.improve === undefined ? 'Not stated for this page.' : Array.isArray(d.improve) ? '' : 'Nothing to change: ' + d.improve.none,
    readable: flow.readable || [], nv: d.notVerified || [], nvNone: d.notVerified ? (d.notVerified.length ? '' : 'Nothing: every line above was run.') : 'Not stated here: see "Know before you approve" on the Summary.', dec, shots: flow.shots || [] };
}

const safeJson = (x) => JSON.stringify(x).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
function itemsOf(d, opts) {
  const v = { NOTE: '', X: [] };
    const n = d.changes.length;
    // A review still failing after its last round (flow state reviewOpen) leads the page: first line, and the review item first.
    const st = opts && opts.flow && opts.flow.state; const open = !!(st && st.reviewOpen);
    const rvNote = open ? 'Review: still failing after ' + (st.reviewRounds || 4) + ' rounds. Its open findings come first' + (typeof st.reviewFindings === 'string' ? ' (all of them: ' + st.reviewFindings + ').' : '.') : '';
    if (open) v.NOTE = rvNote;
    const rev = { id: 'rev', map: 'Review', tag: 'REVIEW', special: 'rev', title: (open ? 'Review still failing: ' : 'Review: ') + d.review.fixed.length + ' fixed' + (d.review.left.length ? ', ' + d.review.left.length + (open ? ' open' : ' left out') : ''), fixed: d.review.fixed.map((r) => [r.finding, r.fix]), left: d.review.left.map((r) => [r.finding, r.why]) };
    // What only the user can settle (STATE park) comes before everything else; its task is not finished. The record has the task.
    const pk = Array.isArray(d.parked) && d.parked.length ? d.parked : null; const rec = st && Array.isArray(st.parked) ? st.parked : [];
    const taskOf = (x) => (rec.find((p) => p.what === x.what && p.why === x.why) || {}).task;
    const park = pk ? { id: 'park', map: 'Needs you', tag: 'NEEDS YOU', special: 'park', title: PARKED_HEADING, files: pk.map((x) => [x.what, x.why, taskOf(x) ? 'Task ' + taskOf(x) + ': not finished: waits for you' : '']) } : null;
    if (park) v.NOTE = (v.NOTE ? v.NOTE + ' ' : '') + park.files.length + ' point' + (park.files.length > 1 ? 's' : '') + ' only you can settle: shown first.';
    // The extra files (STATE extra: not in the plan the user approved) come next, under a plain heading.
    const ext = Array.isArray(d.extras) && d.extras.length ? { id: 'ext', map: 'Extra files', tag: 'EXTRA', special: 'ext', title: EXTRAS_HEADING, files: d.extras.map((x) => [x.file, x.why]) } : null;
    if (ext) v.NOTE = (v.NOTE ? v.NOTE + ' ' : '') + ext.files.length + ' extra file' + (ext.files.length > 1 ? 's' : '') + ' not in the plan you approved: shown ' + (park ? 'next' : 'first') + '.';
    // The locked tests the supervisor's signed unlock opened (STATE unlock) come right after the extra files, under a plain heading.
    // Each with what changed (flow-unlock.js change): the count of lines removed and added, and the changed lines, old → new.
    const chg = (x) => { const c = ((opts && opts.unlockChanges) || {})[x.test]; return !c ? ['', []] : c.note ? [c.note, []] : [c.removed + ' line' + (c.removed === 1 ? '' : 's') + ' removed, ' + c.added + ' added' + (c.more ? ' (the first ' + c.lines.length + ' changed lines shown)' : ''), c.lines]; };
    // A fix of my own in the loose way (flow-loose-guard.js: no second agent signed it) changes the heading, so it never claims one did.
    const mine = ((st && st.unlocks) || []).some((u) => u && u.loose);
    const unl = Array.isArray(d.unlocks) && d.unlocks.length ? { id: 'unl', map: 'Unlocked tests', tag: 'UNLOCK', special: 'unl', mine, title: mine ? UNLOCKS_MINE : UNLOCKS_HEADING, files: d.unlocks.map((x) => [x.test, x.why].concat(chg(x))) } : null;
    if (unl) v.NOTE = (v.NOTE ? v.NOTE + ' ' : '') + unl.files.length + ' locked test' + (unl.files.length > 1 ? 's' : '') + (mine ? ' fixed after they were locked, with the old and new lines' : ' fixed after a second agent approved the fix') + ': shown ' + (ext || park ? 'next' : 'first') + '.';
    // What the supervisor settled in the user's place (flow-supervisor.js) leads the page: plan changes first, each with the user's
    // message, its tasks and the files added to the plan the user approved; then decisions, unlocks with their lines, silent runs.
    const sv = Array.isArray(d.supervisor) && d.supervisor.length ? d.supervisor : null; const ws = (a) => (a && a.length ? a.join(', ') : 'none');
    const svExtra = (x) => { const r = ((st && st.superReplans) || []).find((p) => p.message === x.what && p.verdict === x.verdict); const s = ((st && st.settled) || []).find((p) => p.point === x.what && p.verdict === x.verdict);
      // Whether the hooks saw a run of the supervisor around this verdict's write (flow-witness.js): from the hooks' records, not explain.json.
      const h = ((opts && opts.supervisor) || []).find((p) => p.what === x.what && p.verdict === x.verdict && p.kind !== 'run'); const seen = h ? (h.seen ? 'Supervisor run seen by the hooks.' : 'NO supervisor run seen by the hooks: this verdict rests on its record alone.') : '';
      return [r ? 'Tasks added: ' + ws(r.added) + ' · changed: ' + ws(r.changed) + ' · dropped: ' + ws(r.dropped) + ' · files added to the plan you approved: ' + ws(r.files) : s && s.answer ? 'Decided: ' + s.answer : '', seen].filter(Boolean).join(' · '); };
    const svLines = (x) => { const u = ((st && st.unlocks) || []).find((p) => p.test === x.what && p.lines); return u ? u.lines.minus.map((l) => '- ' + l).concat(u.lines.plus.map((l) => '+ ' + l)) : []; };
    const SVK = { replan: 'Plan change, your words: ', decision: 'Decision: ', unlock: 'Locked test: ', run: '' };
    const sup = sv ? { id: 'sup', map: 'Supervisor', tag: 'SUPERVISOR', special: 'sup', title: SUPERVISOR_HEADING, files: sv.map((x) => [(SVK[(((opts && opts.supervisor) || []).find((p) => p.what === x.what && p.verdict === x.verdict) || {}).kind] || '') + x.what, x.verdict + ': ' + x.why, svExtra(x), svLines(x)]) } : null;
    if (sup) v.NOTE = sup.files.length + ' thing' + (sup.files.length > 1 ? 's' : '') + ' the supervisor settled or refused in your place: shown first.' + (v.NOTE ? ' ' + v.NOTE : '');
    // What was done past a rule (flow-loose.js), straight from the system's record, grouped, riskiest first: the very first item.
    const pg = opts && Array.isArray(opts.past) && opts.past.length ? opts.past : null; const pn = pg ? pg.reduce((n, g) => n + g.count, 0) : 0;
    const past = pg ? { id: 'past', map: 'Past a rule', tag: 'PAST A RULE', special: 'past', title: opts.pastHeading || 'What I did past a rule', meta: pn + ' in all, riskiest first', groups: pg.map((g) => [g.label, g.count, g.items]) } : null;
    // The open problems lead even then: tests that fail, then a review still failing (its sentence moved to the front).
    const rest = String(v.NOTE || '').replace(rvNote, '').replace(/\s+/g, ' ').trim();
    if (past) v.NOTE = (pg[0].kind === 'no-tests' || pg[0].kind === 'tests-red' ? pg[0].label + '. ' : '') + (rvNote ? rvNote + ' ' : '') + pn + ' thing' + (pn > 1 ? 's' : '') + ' I did past a rule, written by the system: shown first.' + (rest ? ' ' + rest : '');
    v.X = (past ? [past] : []).concat(sup ? [sup] : []).concat(park ? [park] : []).concat(ext ? [ext] : []).concat(unl ? [unl] : []).concat(open ? [rev] : []).concat([pageItem(Object.assign({}, d.summary, { id: 'sum', map: 'Summary' }), { tag: 'START', kind: 'Summary', meta: d.summary.meta || '' })])
      .concat(d.changes.map((c, i) => pageItem(c, { tag: c.id, kind: 'Change ' + (i + 1) + ' of ' + n + (c.from ? ' · ' + c.from : ''), meta: c.where || '' })))
      .concat((open ? [] : [rev]).concat([
        recordItem(d, (opts && opts.flow) || {}),
        { id: 'les', map: 'Lesson', tag: 'LESSON', special: 'les', title: 'Lesson: ' + d.lesson.title, card: d.lesson.card, quiz: d.lesson.quiz.map((q) => [q.q, q.options, q.answer, q.why]) }]));
  const noteLine = 'var NOTE=' + safeJson(v.NOTE) + ';'; const itemsLine = 'var X=' + safeJson(v.X) + ';';
  // the items as the data line carries them (JSON drops what is undefined): the same objects the hooks read back
  return { note: v.NOTE, X: JSON.parse(itemsLine.slice('var X='.length, -1)), noteLine, itemsLine };
}

module.exports = { itemsOf, EXTRAS_HEADING, UNLOCKS_HEADING, UNLOCKS_MINE, PARKED_HEADING, SUPERVISOR_HEADING };
