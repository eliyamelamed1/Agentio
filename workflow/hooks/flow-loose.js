'use strict';
// The way of working: "loose" (the normal one) or "strict" (every rule blocks, as before). The user switches it by typing the whole
// message "flow trust" (loose) or "flow strict" (strict), the way "flow off" is typed: only flow-turn.js takes it, from a real prompt
// (hook event and session id), never from a session that scheduled a prompt (flow-witness.js), and every switch leaves a receipt
// (guards/receipts.js). The way is kept in the state home (way.json), out of the repo and the config, for every flow and project
// from then on. No STATE verb sets it, and the guard blocks every agent write to the state home (flow-guard.js).
// Nothing set: the loose way. In the kit's own tests (AGENTIO_TEST=1, set by run-tests.js and the test helpers) the default is strict,
// so a test runs today's rules unless it sets the loose way itself (say "flow trust").
//
// For the builders of the next steps: a block that only slows the work is wrapped like this, in the hook that has the state:
//   const LO = require('./flow-loose');
//   if (LO.loose()) LO.loosened(dir, state, { kind: 'outside-task', what: rel, detail: 'not in task T2' });   // then save the state
//   else block('...as today...');
// or in one line: if (!LO.pass(dir, state, { kind, what, detail })) block('...'). The record is hook-written state, like extras;
// flow-stamp.js stamps it, so a record made after the result page was built voids that page, and build-page.js shows every record,
// grouped by kind, riskiest first, or refuses the page. A PreToolUse rule saves its record only once no other rule blocked the call.
// The safety list never goes through here (research section 4): secrets, push, the approvals, the records, the live kit, receipts.
const fs = require('fs');
const L = require('./flow-lib');

const WAYS = ['loose', 'strict'];
const TYPED = /^\/?flow\s+(strict|trust)[\s.!]*$/i; // the whole message, any case, a final "." or "!" (like "flow off")
const file = () => L.stateHome() + '/way.json';
/** The way now: "loose" or "strict". */
function way() {
  const j = L.readJson(file(), null); if (j && WAYS.includes(j.way)) return j.way;
  return process.env.AGENTIO_TEST === '1' ? 'strict' : 'loose';
}
const loose = () => way() === 'loose';

/** The user's own typed "flow trust" / "flow strict" (flow-turn.js, after its check for a real prompt). receipt(what): the turn's
 *  receipt. Returns the line for this turn, or null when the message is not one of the two. */
function typed(input, text, receipt) {
  const m = TYPED.exec(String(text || '').trim()); if (!m) return null;
  const to = m[1].toLowerCase() === 'strict' ? 'strict' : 'loose'; const words = 'flow ' + m[1].toLowerCase();
  if (require('./flow-witness').scheduled(input && input.session_id)) return '[flow] The way was not changed: this session scheduled a prompt, so "' + words + '" cannot be told from the user\'s own message. It stays the ' + way() + ' way.';
  fs.mkdirSync(L.stateHome(), { recursive: true });
  const tmp = file() + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ way: to, at: new Date().toISOString(), session: (input && input.session_id) || null, prompt: words })); fs.renameSync(tmp, file());
  receipt('the ' + to + ' way (' + words + '), for every flow');
  return '[flow] The user chose the ' + to + ' way, for every flow from now on: ' + (to === 'loose' ? 'past a rule that only slows the work, act; the system records it and the result page lists it. The safety rules still block.' : 'every rule blocks as before.') + ' Say so in one line.';
}

/** The kinds of record, riskiest first: the result page shows the groups in this order. A new kind is added here, with its label. */
const KINDS = [
  ['tests-red', 'Tests fail: the last full run was red'],
  ['no-tests', 'No tests ran: no test command was found'],
  ['test-changed', 'Tests I changed'],
  ['test-setting', 'Test settings I edited'],
  ['after-review', 'Changes after the review'],
  ['unreadable', 'Commands the system could not read'],
  ['outside-task', 'Files outside the task or the plan'],
  ['tests-first', 'Code written before its test failed'],
  ['need', 'Questions for you, kept for the end'],
  ['plan-change', 'Plan changes from your words'],
  ['no-flow', 'Edits with no flow open'],
  ['review-open', 'Review still failing after its last round'],
  ['cut', 'Text cut to fit the page'],
  ['pace', 'Pace notes written by me'],
  ['time-limit', 'Time limit raised'],
];
const LABEL = Object.fromEntries(KINDS);
const MAX_LEN = 300;
const cut = (s) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > MAX_LEN ? t.slice(0, MAX_LEN - 1) + '…' : t; };
/** Records one thing let through past a rule: { kind, what, detail } into state.loosened, with the task, phase and time. Changes `state`
 *  in place; the caller saves it. The same kind, what and detail again is not a new record. Returns the record, or null for a repeat. */
function loosened(dir, state, rec) {
  if (!state || !rec || !LABEL[rec.kind]) throw new Error('flow-loose: unknown kind "' + (rec && rec.kind) + '" (known: ' + KINDS.map((k) => k[0]).join(', ') + ')');
  const e = { kind: rec.kind, what: cut(rec.what), detail: cut(rec.detail), task: state.current || null, phase: state.phase || null, at: new Date().toISOString() };
  const list = Array.isArray(state.loosened) ? state.loosened : [];
  if (list.some((x) => x.kind === e.kind && x.what === e.what && x.detail === e.detail)) return null;
  state.loosened = list.concat(e); return e;
}
/** The loose way: record and return true (the caller allows). The strict way: false (the caller blocks, as today). */
function pass(dir, state, rec) { if (!loose()) return false; loosened(dir, state, rec); return true; }
/** A flow opens (flow-state.js start): the edits made with no flow open, kept in the state home by guards/rules/flow-first.js, move
 *  into its record ("no-flow"), so its result page lists them. Returns how many. */
function fromNoFlow(dir, state) {
  let log = []; try { log = L.guard('rules/flow-first').take(L, dir); } catch (e) { return 0; } // no guards beside the hooks: nothing kept
  for (const x of log) loosened(dir, state, { kind: 'no-flow', what: x.file, detail: 'edited with no flow open (' + (x.why || 'a change across files') + ') on ' + String(x.at || '').replace('T', ' ').slice(0, 16) });
  return log.length;
}

const HEADING = 'What I did past a rule (written by the system)';
/** The records as the result page shows them: [{ kind, label, count, items: [[what, detail, where, when, lines]] }], riskiest group
 *  first. linesOf(test): a changed test's old and new lines ('- old', '+ new'), shown once, on its latest "test-changed" record. */
function groups(list, linesOf) {
  const recs = Array.isArray(list) ? list.filter((x) => x && LABEL[x.kind]) : [];
  const last = (x, items) => x.kind === 'test-changed' && linesOf && items.filter((y) => y.what === x.what).pop() === x;
  return KINDS.map(([kind, label]) => { const items = recs.filter((x) => x.kind === kind); return { kind, label, count: items.length, items: items.map((x) => [x.what, x.detail, [x.task ? 'Task ' + x.task : '', x.phase ? 'phase ' + x.phase : ''].filter(Boolean).join(' · '), String(x.at || '').replace('T', ' ').slice(0, 16)].concat(last(x, items) ? [linesOf(x.what) || []] : [])) }; }).filter((g) => g.count);
}
/** The text as the page's data holds it (build-page.js render: JSON, "<" escaped). */
const shown = (s) => JSON.stringify(String(s)).slice(1, -1).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
/** Why a built page does not show every record (the heading, each what and detail), or []: build-page.js then refuses the page. */
function pageProblems(html, list) {
  const recs = Array.isArray(list) ? list : []; if (!recs.length) return [];
  const out = []; const h = String(html || '');
  if (!h.includes(shown(HEADING))) out.push('past a rule: the page has no "' + HEADING + '" part, but the system recorded ' + recs.length + ' thing' + (recs.length > 1 ? 's' : '') + ' done past a rule');
  for (const x of recs) if (!LABEL[x && x.kind] || !h.includes(shown(x.what)) || !h.includes(shown(x.detail))) out.push('past a rule: "' + (x && x.what) + '" (' + (x && x.kind) + ') is on the system\'s record but not on the page: every record is shown');
  return out;
}
module.exports = { way, loose, typed, TYPED, KINDS, loosened, pass, fromNoFlow, cut, HEADING, groups, pageProblems, file };
