'use strict';
// The supervisor (T11): the kit's reviewer role codebase-owner, as the kit installed it, settles in the user's place what would stop the
// flow mid-way. Each verdict is a record it writes with the Write tool; the hooks check it, then a STATE command applies it:
//  1. a wrong locked test: .flow/UNLOCK-<task>.md, then STATE unlock <test file> (flow-unlock.js);
//  2. an open decision within the approved plan (what STATE need or STATE park asked): .flow/SETTLE.md, then STATE settle;
//  3. a plan change the user's own message asked for: .flow/REPLAN-OK.md, then STATE replan --supervisor (after STATE replan passed).
// Checked every time: the record's last write is a Write by an agent whose agent_type is exactly codebase-owner (guards/independence.js
// signer), in the flow's own Claude Code session (sessionProblem), and every codebase-owner definition Claude Code may load is the kit's
// own, unchanged (roleProblem). One verdict per point; a refusal is final. Never the supervisor's: the interview, the first plan approval, the final approval, kit/seal/scope ok, /flow off and
// stop, the config, and what only the user can give (USER_ONLY: a secret, an access, a push or publish, spending, deleting data). The hooks
// log each codebase-owner run in the tests, build, simplify and verify phases (SubagentStart/Stop); the result page lists every verdict, every refusal and
// every run that left none, first (list), each verdict with whether the hooks saw its run. A verdict also needs that run (flow-witness.js:
// SubagentStart before its write, SubagentStop after, one session and Claude Code process, its transcript holding the Write).
// Honest limits: the main agent starts the supervisor and writes its request. An agent defined for one session only (claude --agents)
// is invisible to a hook: flow-guard blocks a nested claude (-p, --agents, -c, --resume ... in any spelling it can read) while a flow
// is open, and a verdict from another session or process than the user's approval is refused. A script of the agent's own can still
// write the hooks' records (no Bash child is sandboxed): every record it must forge is one more step, and the page shows each run seen.
// Switch: flow.supervisor (on unless the owner sets false) covers all three; flow.agentUnlock: false switches off only the unlock.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const L = require('./flow-lib'); const T = require('./flow-timeline'); const RP = require('./flow-replan'); const S = require('./flow-seal');

const ROLE = 'codebase-owner';
const PHASES = ['tests', 'build', 'verify', 'simplify'];
const SETTLE = '.flow/SETTLE.md'; const REPLAN_OK = '.flow/REPLAN-OK.md';
const MIN_WHY = 10; const MAX_WHY = 300; const MAX_ASKS = 20; const MAX_ASK = 4000;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const IND = () => L.guard('independence');
const uniq = (a) => Array.from(new Set(a));
/** The owner's switch: on unless flow.supervisor is false (the project's config, else its home's). */
const on = (dir) => L.setting(dir, 'flow.supervisor') !== false;
const OFF = 'the supervisor is switched off (flow.supervisor is false in agentio.config.json): this waits for the user';
/** What only the user can give: never settled by the supervisor, parked for the final approval. A tripwire, read on the page too. */
const USER_ONLY = [
  [/\b(secrets?|passwords?|passphrases?|tokens?|api[ -]?keys?|credentials?|private keys?|ssh keys?)\b/i, 'a secret'],
  [/\b(access|permissions?|log ?in to|grant)\b/i, 'an access'],
  [/\b(push|pushes|pushing|publish\w*|release|deploy\w*)\b/i, 'a push or a publish'],
  [/\b(spend\w*|pay|pays|paid|payment|purchase\w*|buy|billing|subscription|money|budget)\b/i, 'spending'],
  [/\b(delet|wip|eras|purg|truncat|drop)\w*\b[^.]*\b(data|database|tables?|records?|users?|accounts?|backups?)\b|\b(data|database|tables?|backups?)\b[^.]*\b(delet|wip|eras|purg|truncat)\w*/i, 'deleting data'],
];
const userOnly = (t) => (USER_ONLY.find(([re]) => re.test(t)) || [])[1] || null;
/** A change to scope, files or acceptance: a replan, never a settled decision. A tripwire too. */
const SCOPE = /\b(add|adds|adding|another|new|extra|drop|drops|dropping|remove|removes|skip|skips)\s+(a\s+|the\s+)?(tasks?|files?|features?|tests?|screens?|pages?|endpoints?)\b|\bscope\b|\bacceptance\b|\bdone when\b|\b(not in|outside)\s+the\s+plan\b/i;

/** The one value of a body line ("Test: x"), or null when it is missing or there twice. */
function field(text, name) {
  const all = String(text).split(/\r?\n/).filter((l) => l.startsWith(name + ':'));
  return all.length === 1 ? all[0].slice(name.length + 1).trim() : null;
}
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** The record's "Lines:" block: { minus: [...], plus: [...] } (each line without its "- " or "+ "), or null when there is none. */
function linesOf(text) {
  const all = String(text).split(/\r?\n/); const i = all.findIndex((l) => /^Lines:\s*$/.test(l)); if (i < 0) return null;
  const out = { minus: [], plus: [] };
  for (const l of all.slice(i + 1)) { if (!/^[-+]( |$)/.test(l)) break; out[l[0] === '-' ? 'minus' : 'plus'].push(l.slice(2).replace(/[ \t]+$/, '')); }
  return out.minus.length || out.plus.length ? out : null;
}
/** The real -/+ lines between two texts, in the same shape (longest common lines, as the result page shows them). */
function diffLines(a, b) {
  const out = { minus: [], plus: [] };
  for (const l of IND().lineDiff(String(a).split(/\r?\n/), String(b).split(/\r?\n/))) out[l[0] === '-' ? 'minus' : 'plus'].push(l.slice(2).replace(/[ \t]+$/, ''));
  return out;
}
const sameLines = (x, y) => !!x && !!y && JSON.stringify(x.minus) === JSON.stringify(y.minus) && JSON.stringify(x.plus) === JSON.stringify(y.plus);
/** The message a replan record quotes: its "> " lines, joined. */
const quoteOf = (text) => String(text).split(/\r?\n/).filter((l) => /^>( |$)/.test(l)).map((l) => l.slice(2)).join('\n');

/** What a signed record says, read when the guard records its Write: { kind, key, what, verdict, why } or null. */
function verdictOf(rel, text) {
  const f = path.basename(String(rel)); const verdict = (field(text, 'Verdict') || '').toLowerCase(); const why = clean(field(text, 'Why'));
  if (!verdict || !why) return null;
  if (/^UNLOCK-/i.test(f)) { const t = L.norm(field(text, 'Test') || '').replace(/^(\.\/)+/, ''); return t ? { kind: 'unlock', key: L.lower(t), what: t, verdict, why } : null; }
  if (/^SETTLE\.md$/i.test(f)) { const p = clean(field(text, 'Point')); return p ? { kind: 'decision', key: sha(p), what: p, verdict, why } : null; }
  if (/^REPLAN-OK\.md$/i.test(f)) { const m = field(text, 'Message sha256'); return m ? { kind: 'replan', key: m, what: quoteOf(text), verdict, why } : null; }
  return null;
}
/** The supervisor's verdicts of one point, oldest first (the guard's authors log). */
const verdicts = (dir, kind, key) => IND().readLog(dir).filter((r) => r.v && r.ids && r.type === ROLE && r.v.kind === kind && r.v.key === key);
/** One verdict per point, a refusal final: null, or why not. */
function once(dir, kind, key, what) {
  const v = verdicts(dir, kind, key);
  if (v.length > 1) return 'one verdict per point: the supervisor wrote ' + v.length + ' verdicts for ' + what + ' (the first was "' + v[0].v.verdict + '"). Only the first counts, and a refusal is final: it waits for the user.';
  return v.length ? null : 'the hooks saw no supervisor verdict for ' + what + ': the codebase-owner writes its record with the Write tool.';
}

// Every place Claude Code may load a codebase-owner from (subfolders, every .claude/agents above the project, the config and managed
// folders), checked against the install manifest, and the guard's lock on them: flow-roles.js.
const { agentDirs, roleProblem } = require('./flow-roles');
const W = require('./flow-witness'); // the run ledger, the process, the transcripts behind a verdict and a kept message
/** The Claude Code sessions the flow's receipts name (the user's own approvals kept in the state: the plan, the result). */
const sessions = (state) => uniq(Object.values((state && state.receipts) || {}).map((r) => r && r.session).filter((s) => typeof s === 'string' && s));
/** Why a verdict's recorded write (rec: its authors-log line) is not from the flow's own session, or null. A subagent's hook input
 *  carries its main session's id; a nested session (`claude -p --agents ...` run from a shell) has its own, and may define a
 *  codebase-owner of its own, so its verdict never counts. No receipt names a session (none approved by a typed message): no check. */
function sessionProblem(state, rel, rec) {
  const own = sessions(state); if (!own.length || (rec && rec.sid && own.includes(rec.sid))) return null;
  return rel + ' was written in ' + (rec && rec.sid ? 'Claude Code session ' + rec.sid : 'no named Claude Code session') + ', not in this flow\'s own (' + own.join(', ') + ', the session of the user\'s approval): a verdict from another session (a nested `claude --agents` defines a codebase-owner of its own) does not count. Spawn the supervisor in this session; after a new session (/clear) the point waits for the user.';
}

/** SubagentStart / SubagentStop of a codebase-owner while a flow is in the tests, build, simplify or verify phase: one line in the guard's
 *  authors log (its session, its Claude Code process, the role check at that moment, at the stop its transcript), so a verdict counts only
 *  inside a run the hooks saw (flow-witness.js) and the result page can name a run that wrote no verdict. Never throws. */
function onRun(event, input) {
  try {
    if (!input || typeof input.agent_id !== 'string' || !/^[\w.:@-]{1,160}$/.test(input.agent_id)) return;
    const H = require('./flow-home'); const root = L.projectDir(input); const stop = event !== 'SubagentStart';
    if (input.agent_type !== ROLE && !stop) return; // a stop without its type still ends a codebase-owner run logged at its start
    for (const d of H.isHome(root) ? H.projects(root) : [root]) {
      const s = L.readState(d); if (!L.isOn(s) || !PHASES.includes(s.phase)) continue;
      if (input.agent_type !== ROLE && !IND().readLog(d).some((r) => r.run === input.agent_id && r.ev === 'start')) continue;
      const line = { run: input.agent_id, ev: stop ? 'stop' : 'start', at: new Date().toISOString(), sid: typeof input.session_id === 'string' ? input.session_id : null, pid: W.claudePid(), role: roleProblem(d, s) || undefined };
      if (stop && typeof input.agent_transcript_path === 'string') line.tx = input.agent_transcript_path;
      fs.mkdirSync(L.stateHome(), { recursive: true }); fs.appendFileSync(IND().logPath(d), JSON.stringify(line) + '\n');
    }
  } catch (e) { /* a record only */ }
}
/** Everything the supervisor did in this flow, for STATE status and the result page: replans first, then decisions, unlocks, and the
 *  runs that left no verdict. [{ kind, what, verdict, why, by, seen }]; seen: the hooks saw a run of its writer around the write. */
function list(dir) {
  const log = IND().readLog(dir); const order = ['replan', 'decision', 'unlock', 'run'];
  const v = log.filter((r) => r.v && r.ids && r.type === ROLE).map((r) => ({ kind: r.v.kind, what: r.v.what, verdict: r.v.verdict, why: r.v.why, by: r.who, seen: W.seen(log, r) }));
  const signed = new Set(v.map((x) => x.by));
  const runs = uniq(log.filter((r) => r.run && r.ev === 'start').map((r) => r.run)).filter((id) => !signed.has(id))
    .map((id) => ({ kind: 'run', what: 'supervisor run ' + id, verdict: 'none', why: 'it wrote no verdict record', by: id, seen: true }));
  return v.concat(runs).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
const LABEL = { replan: 'Plan change', decision: 'Decision', unlock: 'Locked test', run: 'Run' };
const SEEN = (s) => (s.kind === 'run' ? '' : s.seen ? ' (a supervisor run the hooks saw)' : ' (NO supervisor run seen by the hooks)');
/** For STATE status: what the supervisor did, and the user's messages kept since the last plan approval (a plan change may answer one).
 *  A message is named by its sha256 only: its text stays in the out-of-repo state (it may hold what the user pasted). */
function lines(dir, state) {
  const x = list(dir); const since = lastApproval(state || {}); const asks = ((state || {}).userAsks || []).filter((a) => a.at > since && !a.used);
  return 'What the supervisor decided (explain.json "supervisor": {what, verdict, why} each):\n' + (x.length ? x.map((s) => '- ' + LABEL[s.kind] + ': ' + JSON.stringify({ what: s.what, verdict: s.verdict, why: s.why }) + SEEN(s)).join('\n') : '- none')
    + '\nThe user\'s messages since the last plan approval (sha256 of the words the supervisor quotes; time):\n' + (asks.length ? asks.map((a) => '- ' + a.sha + ' ' + a.at).join('\n') : '- none');
}
/** explain.json "supervisor": the list word for word, and no other entry. rec: list(dir), or null without a flow state. */
function pageProblems(have, rec) {
  if (have !== undefined && (!Array.isArray(have) || have.some((x) => !x || typeof x.what !== 'string' || typeof x.verdict !== 'string' || typeof x.why !== 'string'))) return ['supervisor must be a list of { "what", "verdict", "why" }'];
  if (!rec) return [];
  const got = have || []; const same = (a, b) => a.what === b.what && a.verdict === b.verdict && a.why === b.why; const out = [];
  for (const s of rec) if (!got.some((x) => same(x, s))) out.push('supervisor: ' + JSON.stringify({ what: s.what, verdict: s.verdict, why: s.why }) + ' is missing: list every verdict, refusal and silent run of the supervisor word for word (STATE status prints them); the page shows them first');
  for (const x of got) if (!rec.some((s) => same(x, s))) out.push('supervisor: "' + x.what + '" (' + x.verdict + ') is no verdict the hooks recorded: list only what STATE status prints, word for word');
  return out;
}

/** The plan's tasks as the user approved them: [{ id, files, tests }]. */
const planOf = (tasks) => (tasks || []).map((t) => ({ id: t.id, files: (t.files || []).slice(), tests: (t.tests || []).slice() }));
const cleanAsk = (text) => String(text).replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>/gi, '').trim().slice(0, MAX_ASK);
/** flow-turn: the user's own words mid-work (the replan nudge's condition) kept as the message a supervisor's replan may answer, with
 *  its session and transcript (replan checks it is a plain user entry there: flow-witness.js askProblem). The text stays in the
 *  out-of-repo state only (the .flow/state.json copy keeps its sha256). A message that holds what looks like a secret is not kept:
 *  returns the line that says so (a plan change for it waits for the user's /flow ok), else null. */
function keep(dir, state, text, input) {
  const t = cleanAsk(text); let secret = null; try { secret = L.guard('secrets').kindOf(t) || (/\b[a-z][\w+.-]*:\/\/[^:\s/@]+:[^@\s]+@/i.test(t) ? 'a password in a link' : null); } catch (e) { secret = 'unknown (the secret check could not run)'; }
  if (secret) return '[flow] This message holds what looks like a secret (' + secret + '), so the hooks did not keep it: a plan change for it waits for the user\'s /flow ok.';
  state.userAsks = (state.userAsks || []).concat({ text: t, sha: sha(t), at: new Date().toISOString(), session: (input && typeof input.session_id === 'string' && input.session_id) || null, tx: (input && typeof input.transcript_path === 'string' && input.transcript_path) || null }).slice(-MAX_ASKS);
  L.writeState(dir, state); return null;
}
/** The last plan approval, the user's or the supervisor's (ISO time, '' when none was recorded). */
const lastApproval = (state) => [((state.receipts || {}).plan || {}).at, ((state.receipts || {}).supervisorPlan || {}).at].filter(Boolean).sort().pop() || '';

/** STATE settle: the supervisor's verdict on an open point (STATE need, or a parked one). { text } or { error }; changes `state`. */
function settle(dir, state) {
  if (!on(dir)) return { error: OFF + '.' };
  if (!PHASES.includes(state.phase)) return { error: 'settle is for the tests, build, verify and simplify phases (now: ' + state.phase + ').' };
  if (RP.waiting(state) || !(state.approvals && state.approvals.plan && state.approvedPlan)) return { error: 'settle needs the approved plan (no replan open): a decision is settled only within it.' };
  let text; try { text = fs.readFileSync(dir + '/' + SETTLE, 'utf8'); } catch (e) { return { error: SETTLE + ' is missing: spawn the supervisor (codebase-owner) with the open point; it writes its verdict there with the Write tool (its role file, "Supervisor").' }; }
  const sigs = IND().headers(text); const [, role, , cls, h] = sigs[0] || [];
  if (sigs.length !== 1 || role !== ROLE || cls !== 'plan') return { error: SETTLE + ' needs one signed header: "Reviewer: codebase-owner", "Model: <model>", "I did not write this.", "Reviewed: plan <hash of the approved plan>".' };
  if (h !== state.approvedPlan || L.planHash(dir) !== state.approvedPlan) return { error: SETTLE + ': it signs another plan than the approved one (' + String(state.approvedPlan).slice(0, 12) + '): a decision is settled within the approved plan only.' };
  const point = clean(field(text, 'Point')); const verdict = (field(text, 'Verdict') || '').toLowerCase(); const why = clean(field(text, 'Why')); const answer = clean(field(text, 'Answer'));
  const open = [].concat(state.needBy === 'agent' && state.needYou ? [{ from: 'need', text: clean(state.needYou), why: '' }] : [], (state.parked || []).map((p) => ({ from: 'park', text: p.what, why: p.why, task: p.task })));
  const hit = open.find((p) => p.text === point);
  if (!hit) return { error: SETTLE + ': its one "Point:" line must quote an open point word for word. Open now: ' + (open.map((p) => '"' + p.text + '"').join(', ') || 'none (STATE need or STATE park opens one)') + '.' };
  if (!['settle', 'refuse'].includes(verdict)) return { error: SETTLE + ': its one "Verdict:" line is "settle" or "refuse".' };
  if (why.length < MIN_WHY || why.length > MAX_WHY) return { error: SETTLE + ': its one "Why:" line needs ' + MIN_WHY + ' to ' + MAX_WHY + ' characters.' };
  if (verdict === 'settle' && (answer.length < 2 || answer.length > MAX_WHY)) return { error: SETTLE + ': a settled point needs its one "Answer:" line (what is decided, at most ' + MAX_WHY + ' characters).' };
  const kind = userOnly(hit.text + ' ' + hit.why); if (kind) return { error: 'this point is ' + kind + ': only the user can give that, so it stays parked for the final approval (STATE park), never settled by the supervisor.' };
  if (SCOPE.test(point + ' ' + answer)) return { error: 'this changes the scope, the files or the acceptance of the plan: that is a plan change (STATE replan --start), not a decision the supervisor settles.' };
  if ((state.settled || []).some((x) => x.point === point)) return { error: 'the supervisor already gave its verdict on "' + point + '": one verdict per point, a refusal is final.' };
  const by = IND().signer(dir, SETTLE); if (!by.ok) return { error: by.why };
  const one = once(dir, 'decision', sha(point), '"' + point + '"'); if (one) return { error: one };
  state.settled = (state.settled || []).concat({ point, verdict, answer: verdict === 'settle' ? answer : null, why, by: by.who, from: hit.from, task: hit.task || null, at: new Date().toISOString() });
  T.add(dir, { k: 'settle', verdict });
  // A refused STATE need point moves to the parked list, which only the user's final approval clears: STATE need cannot reword or clear
  // it, and no second verdict can settle it under other words while the first refusal stands unseen.
  if (verdict === 'refuse' && hit.from === 'need') { state.parked = (state.parked || []).concat({ what: point, why: 'the supervisor refused to settle it: ' + why, task: null, at: new Date().toISOString(), refused: true }); state.needYou = null; state.needBy = null; state.needKind = null; }
  if (verdict === 'refuse') return { text: 'The supervisor refused to settle "' + point + '": ' + why + ' It stays open for the user (a refusal is final)' + (hit.from === 'need' ? ': it is parked for the final approval now (STATE status), and the flow goes on with what does not depend on it.' : '.') };
  if (hit.from === 'need') { state.needYou = null; state.needBy = null; state.needKind = null; state.redNoted = false; }
  else {
    state.parked = state.parked.filter((p) => p.what !== point);
    const t = (state.tasks || []).find((x) => x.id === hit.task); if (t && !state.parked.some((p) => p.task === t.id)) t.parked = false;
  }
  return { text: 'Settled by the supervisor (agent ' + by.who + '): ' + answer + '. Go on; the result page lists it first (explain.json "supervisor").' };
}

/** STATE replan --supervisor: the changed plan approved by the supervisor for the user's own message, through the steps of the user's
 *  ok (page, fresh critic, apply, plan seal). { text } or { error }; changes `state` only when it applies. */
function replan(dir, state) {
  if (!on(dir)) return { error: OFF + '.' };
  if (!RP.ready(state)) return { error: 'the supervisor approves only a changed plan that is ready: run STATE replan first.' };
  const now = L.planHash(dir);
  if (RP.pageHash(dir) !== now) return { error: '.flow/plan.html does not show this plan. Rebuild it (PAGE plan), then ask again.' };
  const ind = IND().check(dir, state, 'critic'); if (!ind.ok) return { error: ind.why };
  const c = RP.compare(dir, state); if (c.error) return c;
  const since = lastApproval(state); const asks = (state.userAsks || []).filter((a) => a.at > since && !a.used);
  if (!asks.length) return { error: 'no message of the user is kept since the last plan approval: a plan change waits for the user\'s /flow ok. Only the user\'s own words mid-work (4 words or more, not an ok or a command) can back the supervisor\'s approval.' };
  let text; try { text = fs.readFileSync(dir + '/' + REPLAN_OK, 'utf8'); } catch (e) { return { error: REPLAN_OK + ' is missing: spawn the supervisor (codebase-owner) with the user\'s message and STATE plan-diff; it writes its verdict there with the Write tool.' }; }
  const sigs = IND().headers(text); const [, role, , cls, h] = sigs[0] || [];
  if (sigs.length !== 1 || role !== ROLE || cls !== 'plan') return { error: REPLAN_OK + ' needs one signed header: "Reviewer: codebase-owner", "Model: <model>", "I did not write this.", "Reviewed: plan <hash from STATE hash>".' };
  if (h !== now) return { error: REPLAN_OK + ': it signs another plan (' + h.slice(0, 12) + ') than the changed one (' + now.slice(0, 12) + ').' };
  const verdict = (field(text, 'Verdict') || '').toLowerCase(); const why = clean(field(text, 'Why')); const msgSha = field(text, 'Message sha256');
  if (!['approve', 'refuse'].includes(verdict)) return { error: REPLAN_OK + ': its one "Verdict:" line is "approve" or "refuse".' };
  if (why.length < MIN_WHY || why.length > MAX_WHY) return { error: REPLAN_OK + ': its one "Why:" line needs ' + MIN_WHY + ' to ' + MAX_WHY + ' characters.' };
  const ask = asks.find((a) => a.sha === msgSha);
  if (!ask) return { error: REPLAN_OK + ': its "Message sha256:" names no message of the user kept since the last plan approval (one message backs one plan change).' };
  const doubt = W.askProblem(state, ask, (t) => cleanAsk(require('./flow-said').said(t))); if (doubt) return { error: 'the message ' + msgSha.slice(0, 12) + ' cannot back a plan change: ' + doubt + '. This plan change waits for the user: show .flow/plan.html and ask for one /flow ok.' };
  if (quoteOf(text) !== ask.text) return { error: REPLAN_OK + ': it must quote the user\'s message word for word, each line after "> ".' };
  const got = (k) => { const v = field(text, k); return v === null ? null : /^none$/i.test(v) ? [] : v.split(/[\s,]+/).filter(Boolean).sort(); };
  for (const k of ['added', 'changed', 'dropped']) { const v = got(k[0].toUpperCase() + k.slice(1)); if (!v || JSON.stringify(v) !== JSON.stringify(c[k].slice().sort())) return { error: REPLAN_OK + ': its "' + k[0].toUpperCase() + k.slice(1) + ':" line must list the ' + k + ' tasks as the plan has them (' + (c[k].join(', ') || 'none') + ').' }; }
  const base = state.userPlan || planOf(state.tasks); const had = new Set(base.flatMap((t) => t.files.concat(t.tests)).map((f) => L.lower(L.norm(f).replace(/^\.\//, ''))));
  const added = uniq(c.tasks.flatMap((t) => (t.files || []).concat(t.tests || [])).map((f) => L.norm(f).replace(/^\.\//, ''))).filter((f) => !had.has(L.lower(f)));
  for (const f of added) {
    if (/[*?[\]{}]/.test(f)) return { error: 'the changed plan adds ' + f + ', a glob: a plan change the supervisor approves names every new file; this one waits for the user.' };
    const no = require('./flow-extra').refusedWhy(dir, state, f, f); if (no) return { error: 'the changed plan adds ' + f + ': ' + no.trim().replace(/\.?$/, '.') + ' Such a plan change waits for the user.' }; // the refusal whole (a cut at "." emptied it for .claude/ and .git/)
  }
  const by = IND().signer(dir, REPLAN_OK); if (!by.ok) return { error: by.why };
  const one = once(dir, 'replan', msgSha, 'this message'); if (one) return { error: one };
  ask.used = true; const at = new Date().toISOString();
  const entry = { message: ask.text, sha: msgSha, verdict, why, by: by.who, at, added: c.added, changed: c.changed, dropped: c.dropped, files: added };
  state.superReplans = (state.superReplans || []).concat(entry);
  if (verdict === 'refuse') return { text: 'The supervisor refused this plan change: ' + why + ' It waits for the user: show .flow/plan.html and ask for one /flow ok.' };
  if (!state.userPlan) state.userPlan = base;
  const re = RP.apply(dir, state); if (re.error) return re;
  state.approvals.plan = true; state.approvedPlan = L.planHash(dir); S.sealPlan(dir, state);
  state.receipts = Object.assign({}, state.receipts, { supervisorPlan: { at, prompt: ask.text.slice(0, 80), by: by.who } });
  L.guard('receipts').record(dir, { session_id: null, prompt: ask.text }, 'the changed plan, approved by the supervisor (agent ' + by.who + ') for the user\'s message');
  T.add(dir, { k: 'replan-supervisor', by: by.who });
  return { text: re.text.replace('The user approved', 'The supervisor approved') + ' The result page lists it first, with the user\'s message.' };
}
module.exports = { ROLE, PHASES, on, OFF, USER_ONLY, userOnly, SCOPE, field, linesOf, diffLines, sameLines, verdictOf, verdicts, once, agentDirs, roleProblem, sessions, sessionProblem, onRun, list, lines, LABEL, pageProblems, planOf, keep, cleanAsk, lastApproval, settle, replan, SETTLE, REPLAN_OK };
