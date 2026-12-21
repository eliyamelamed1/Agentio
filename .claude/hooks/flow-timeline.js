'use strict';
// The flow's timeline, so "how could the next flow be faster" (the pace retro) and the flow stats start from data, not opinion.
// Kept out of the repo beside the flow state: ~/.claude/flow-state/<id>.timeline.jsonl, one JSON line per event:
//   start {type, task} · phase {from, to} · review {round, lens, result, findings, ids, items [{ids, sev, files}], fixed refs} ·
//   run {what, cmd, ms, ok, why (a failed gate run: timeout, test or setup; cause())} · reopen {} (the user answered the explain stop with words, not an approval) ·
//   wait {from, ms, phase, stop, cause} (a Stop of the main agent until the next prompt: the user's time, never work time; cause:
//   a planned stop (PLANNED), "agent asked", "hook asked", or "turn ended" with nothing asked: the last three are unplanned stops) ·
//   task {id} (the engine moved to this task: its time is until the next task event or the review) · agent {phase, id (short hash), type} (the first write of a sub-agent in a phase) · file {who: main|helper, id, type, path} (a session's or a helper's own session file, the first time an event names it: flow-usage.js reads its numbers) · seal {} · retro {kept, rolledBack} · replan {added, changed, dropped} · replan-start {} · replan-cancel {} (flow-replan.js) · end {how}
//   critic {plan, findings, sev} (a signed plan critic record seen on disk by the next hook event: the plan hash it signed, the count of
//   its ## Findings lines and their tags; never their text; one round per signed plan, the last write of it counts) · mutate {result, ms}
//   (a planted-bug run, flow-mutate.js). Both are counted from the flows whose start event lists them (logs): an older flow reads unknown.
//   mark {page, mark, words} (the user's "flow page clear|long|unclear|missing: words", flow-turn.js) · ask {page} (words at the plan
//   stop that are not its ok: a change asked) · interview {fix, unclear} (one reply to the questions page: a fix to the read-back, its
//   "Unclear:" note). Counted from the flows whose start lists "comfort" (comfort()). The one prompt text kept here: a mark's own words
//   and an unclear note, each capped at WORDS_MAX; the user typed them to be kept, and every copy scrubs them (flow-report.js).
// Written by flow-state.js (phases, red, verify, reviews, seals, the retro gate), the launcher (waits, agents) and flow-turn (end).
// <id>.timelines.json keeps the summaries of the last HISTORY flows of this project. Nothing here holds prompt text (but a page mark's words and an unclear note, above) or file contents.
// Every number is derived from these machine records and from the guard's authors log (who wrote which file, when); the agent whose
// work is measured types none of them. A finding counts as REAL only by evidence: a later write to a file it names, a test written in
// its fix round, or the next reviewer listing it under ## Fixed. Its severity is the reviewer's tag ([high] [medium] [low]).
const fs = require('fs'); const crypto = require('crypto');
const L = require('./flow-lib');
const HISTORY = 5; const MAX_BYTES = 256 * 1024; const CMD_MAX = 80; const TITLE_MAX = 80;
const file = (dir) => L.statePath(dir).replace(/\.json$/, '.timeline.jsonl');
const liveFile = (dir) => L.statePath(dir).replace(/\.json$/, '.timeline-live.json');
const histFile = (dir) => L.statePath(dir).replace(/\.json$/, '.timelines.json');
const short = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 8);
/** Appends one event; never throws (a record must not stop the flow). */
function add(dir, ev) {
  try {
    const f = file(dir); fs.mkdirSync(L.stateHome(), { recursive: true });
    let size = 0; try { size = fs.statSync(f).size; } catch (e) { /* new */ }
    if (size > MAX_BYTES) return false; // a runaway flow stops recording rather than growing without end
    fs.appendFileSync(f, JSON.stringify(Object.assign({ t: new Date().toISOString() }, ev)) + '\n'); return true;
  } catch (e) { return false; }
}
function read(dir) {
  let text = ''; try { text = fs.readFileSync(file(dir), 'utf8'); } catch (e) { return []; }
  return text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
}
const readLive = (dir) => L.readJson(liveFile(dir), null) || {};
const writeLive = (dir, v) => { try { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(liveFile(dir), JSON.stringify(v)); } catch (e) { /* only a record */ } };
const history = (dir) => { const h = L.readJson(histFile(dir), []); return Array.isArray(h) ? h : []; };
/** A new flow opens: the last one's summary goes to the history (capped), its events go. */
function begin(dir, state) {
  const old = read(dir);
  if (old.length) { try { fs.writeFileSync(histFile(dir), JSON.stringify(history(dir).concat(summarize(old)).slice(-HISTORY))); } catch (e) { /* only a record */ } }
  for (const f of [file(dir), liveFile(dir)]) fs.rmSync(f, { force: true });
  add(dir, { k: 'start', type: state.type, phase: state.phase, card: state.card ? { id: state.card.id, tier: state.card.tier } : null, taskTier: state.taskTier, taskTierWhy: state.taskTierWhy, logs: LOGS });
}
/** The events a flow counts from its start on; a flow whose start event does not list one reads it as unknown, never 0. */
const LOGS = ['critic', 'mutate', 'comfort'];
// ---- The user's comfort (T9): per page the user reads, its mark, the wait at its stop and the changes asked there ----
const PAGES = ['questions', 'plan', 'result']; const MARKS = ['clear', 'long', 'unclear', 'missing']; const UNMARKED = 'not marked'; const WORDS_MAX = 220;
const PAGE_OF = { 'questions page': 'questions', 'plan page': 'plan', 'changed plan': 'plan', 'result page': 'result' }; // a wait's cause (causeOf)
/** The page a mark typed now is about: the stop the flow is at, else the last page the user saw (the plan, once the flow is past it). */
function pageOf(s) {
  if (s.phase === 'explain') return 'result';
  if (s.replan && s.replan.ready && !(s.approvals && s.approvals.plan)) return 'plan';
  const ph = Array.isArray(s.phases) ? s.phases : []; const i = ph.indexOf('plan');
  return i >= 0 && ph.indexOf(s.phase) >= i ? 'plan' : 'questions';
}
/** The comfort part of a flow from its checked events: per page { mark ("not marked" when none; the last one counts), waitMs, changes },
 *  the interview's rounds and unclear notes, each page's words. null: the flow did not count it (an older flow reads unknown). */
function comfort(ev, logs) {
  if (!logs.includes('comfort')) return null;
  const pages = Object.fromEntries(PAGES.map((p) => [p, { mark: UNMARKED, waitMs: 0, changes: 0 }])); const words = {}; const unclear = []; let rounds = 0;
  const text = (x) => (typeof x === 'string' && x.trim() ? x.replace(/\s+/g, ' ').trim().slice(0, WORDS_MAX) : null);
  for (const e of ev) {
    if (e.k === 'wait' && PAGE_OF[e.cause]) pages[PAGE_OF[e.cause]].waitMs += e.ms || 0; // a hint only: a break counts too
    else if (e.k === 'mark' && pages[e.page] && MARKS.includes(e.mark)) { pages[e.page].mark = e.mark; words[e.page] = text(e.words); }
    else if (e.k === 'ask' && pages[e.page]) pages[e.page].changes += 1;
    else if (e.k === 'reopen') pages.result.changes += 1;
    else if (e.k === 'interview') { rounds += 1; if (e.fix) pages.questions.changes += 1; if (text(e.unclear)) unclear.push(text(e.unclear)); }
  }
  return { pages, rounds, unclear, words };
}
/** Why the session waits at a Stop: one of the planned stops (PLANNED), a question (the agent's STATE need, or a hook's), or the turn
 *  ended with nothing asked. Any cause outside PLANNED is an unplanned stop. */
const PLANNED = ['questions page', 'plan page', 'changed plan', 'result page'];
function causeOf(s) {
  if (s.phase === 'plan' && !s.approvals.plan) return 'plan page';
  if (s.replan && s.replan.ready && !s.approvals.plan) return 'changed plan';
  if (s.phase === 'explain' && !s.approvals.explain) return 'result page';
  if (s.needYou) return s.needBy === 'hook' ? 'hook asked' : 'agent asked';
  if (s.phase === 'questions' && s.asked && !s.answered) return 'questions page';
  return 'turn ended';
}
/** The session files an event names (flow-usage.js reads them for numbers): the session's own (transcript_path) and a helper's
 *  (agent_transcript_path, else <session folder>/<session id>/subagents/agent-<agent id>.jsonl beside the session's file). */
const FILES_MAX = 200; const SUB = /\/subagents\/agent-[^/]+\.jsonl$/;
function filesOf(input) {
  const out = []; const str = (x) => (typeof x === 'string' && x ? x : null); if (!input) return out;
  const tp = str(input.transcript_path) && L.norm(input.transcript_path); const aid = str(input.agent_id);
  if (tp && !SUB.test(tp)) out.push({ who: 'main', id: short(str(input.session_id) || tp), path: tp });
  if (aid) {
    const own = str(input.agent_transcript_path) ? L.norm(input.agent_transcript_path) : tp && SUB.test(tp) ? tp
      : tp ? tp.replace(/[^/]+$/, '') + (str(input.session_id) || tp.split('/').pop().replace(/\.jsonl$/, '')) + '/subagents/agent-' + aid + '.jsonl' : null;
    if (own) out.push({ who: 'helper', id: short(aid), type: input.agent_type ? String(input.agent_type).slice(0, 40) : null, path: own });
  }
  return out;
}
/** The prompt is the user's own typing, not a harness notice (a background task done, a helper's hand-back: flow-replan.js fromUser):
 *  only the user's prompt ends the user's wait. A notice leaves the wait open; the turn it starts ends in a Stop of its own. */
const typed = (input) => !input || typeof input.prompt !== 'string' || require('./flow-replan').fromUser(input.prompt);
/** The launcher's part, once per event while a flow is on: a Stop starts the user's time, the next prompt ends it; a sub-agent's
 *  first write in a phase is counted; each session's and each helper's file is noted once. blocked: the event was refused (a blocked
 *  Stop is not the end of a turn). */
function onEvent(dir, state, event, input, blocked) {
  if (!L.isOn(state)) return;
  try {
    const live = readLive(dir); let dirty = false;
    for (const f of filesOf(input)) { const seen = live.files = live.files || []; if (seen.includes(f.path) || seen.length >= FILES_MAX) continue; seen.push(f.path); add(dir, Object.assign({ k: 'file' }, f)); dirty = true; }
    if (criticSeen(dir, live)) dirty = true;
    if (event === 'Stop' && !blocked) { live.idle = { t: new Date().toISOString(), phase: state.phase, stop: !!L.waiting(state), cause: causeOf(state) }; dirty = true; }
    else if (event === 'UserPromptSubmit' && live.idle && typed(input)) { const ms = Date.now() - Date.parse(live.idle.t); add(dir, { k: 'wait', from: live.idle.t, ms: ms > 0 ? ms : 0, phase: live.idle.phase, stop: live.idle.stop, cause: live.idle.cause || null }); delete live.idle; dirty = true; }
    else if (event === 'PreToolUse' && input && input.agent_id) {
      const id = short(input.agent_id); const seen = (live.agents = live.agents || {})[state.phase] = live.agents[state.phase] || [];
      if (!seen.includes(id)) { seen.push(id); add(dir, { k: 'agent', phase: state.phase, id, type: input.agent_type ? String(input.agent_type).slice(0, 40) : null }); dirty = true; }
    }
    if (dirty) writeLive(dir, live);
    if (state.issue) require('./flow-issue').beat(dir, state); // the issue's Flow state: last seen at most an hour old
  } catch (e) { /* only a record */ }
}
/** A plan critic record's count: the plan hash it signed (null: not signed for a plan) and its ## Findings lines with their severity
 *  tags (untagged ones are only in findings). A "- none" line is no finding. Counts only, never the text. */
function criticOf(text) {
  const signed = /^I did not write this\.?[ \t]*\r?\nReviewed:[ \t]*plan[ \t]+([0-9a-f]{6,})/m.exec(String(text)); if (!signed) return null;
  const sec = (/^## Findings[ \t]*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(String(text)) || [, ''])[1]; const sev = {}; let findings = 0;
  for (const l of sec.split(/\r?\n/).filter((x) => /^\s*[-*] /.test(x) && !/^\s*[-*]\s+(?:none|no findings?)\b/i.test(x))) { findings += 1; const sv = SEV.exec(l); if (sv) { const k = (sv[1] || sv[2]).toLowerCase(); sev[k] = (sev[k] || 0) + 1; } }
  return { plan: signed[1].slice(0, 12), findings, sev };
}
/** The plan critic's record, read when its size or time changed since the last hook event: a new signed text is one critic event.
 *  True when the live record changed. */
function criticSeen(dir, live) {
  const f = L.flowDir(dir) + '/PLAN-CRITIC.md'; let st; try { st = fs.statSync(f); } catch (e) { return false; }
  const key = st.size + ':' + st.mtimeMs; if (live.critic === key) return false; live.critic = key;
  let text = ''; try { text = fs.readFileSync(f, 'utf8'); } catch (e) { return true; }
  const h = short(text); const c = criticOf(text); if (!c || live.criticText === h) return true;
  live.criticText = h; add(dir, Object.assign({ k: 'critic' }, c)); return true;
}
/** The findings of one review record: the lines under ## Fix and ## Skipped, their checklist ids ([sec-input]) and short titles. */
const SEV = /\[(critical|high|medium|low)\]|\bseverity:\s*(critical|high|medium|low)\b/i;
const FILE = /(?:^|[\s`(])((?:[\w.-]+\/)*[\w-]+\.[A-Za-z]{1,5})(?=[\s`),:;]|$)/g;
function findingsOf(text) {
  const out = { n: 0, ids: [], titles: [], items: [], fixed: [] };
  const fixed = (new RegExp('^## Fixed[ \\t]*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))', 'm').exec(String(text)) || [, ''])[1];
  for (const l of fixed.split(/\r?\n/).filter((x) => /^\s*[-*] /.test(x))) out.fixed.push(...(l.match(/\[([a-z]+(?:-[a-z]+)+)\]/g) || []).map((x) => x.slice(1, -1)), ...Array.from(l.matchAll(FILE)).map((m) => m[1]));
  for (const h of ['Fix', 'Skipped']) {
    const sec = (new RegExp('^## ' + h + '[ \\t]*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))', 'm').exec(String(text)) || [, ''])[1];
    for (const l of sec.split(/\r?\n/).filter((x) => /^\s*[-*] /.test(x))) {
      out.n += 1; const ids = (l.match(/\[([a-z]+(?:-[a-z]+)+)\]/g) || []).map((x) => x.slice(1, -1)); out.ids.push(...ids);
      const sv = SEV.exec(l); out.items.push({ ids, sev: sv ? (sv[1] || sv[2]).toLowerCase() : null, files: Array.from(new Set(Array.from(l.matchAll(FILE)).map((m) => m[1]))).slice(0, 5), skipped: h === 'Skipped' });
      out.titles.push(l.replace(/^\s*[-*] /, '').replace(/\[[a-z-]+\]/g, '').split(/ — | - reason:|reason:/i)[0].trim().slice(0, TITLE_MAX));
    }
  }
  return out;
}
/** A review round ended: one event per record (the code review, a factory lens). */
function reviewRound(dir, round, records) {
  for (const [lens, text] of records) {
    const m = /^RESULT: (PASS|FAIL)\s*$/m.exec(text || ''); if (!m) continue; const f = findingsOf(text);
    add(dir, { k: 'review', round, lens, result: m[1], findings: f.n, ids: f.ids.slice(0, 20), titles: f.titles.slice(0, 5), items: f.items.slice(0, 20), fixed: f.fixed.slice(0, 40) });
  }
}
/** The guard's authors log (guards/independence.js): every write it let through, with its time and file; review-round marks. */
function authors(dir) {
  let text = ''; try { text = fs.readFileSync(L.statePath(dir).replace(/\.json$/, '.authors.jsonl'), 'utf8'); } catch (e) { return []; }
  return text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter((x) => x && x.at && x.file);
}
/** Why a run failed, one of WHY and only on a failed run: the key `why` of a run event, of the summary's runs and of the stats record. */
const WHY = ['timeout', 'test', 'setup']; const whyOf = (ok, why) => (!ok && WHY.includes(why) ? { why } : {});
const run = (dir, what, cmd, ms, ok, why) => add(dir, Object.assign({ k: 'run', what, cmd: String(cmd || '').slice(0, CMD_MAX), ms, ok: !!ok }, whyOf(ok, why)));
/** The cause of a failed run (a result of L.run): its time limit; a failing test in its output (a TAP "not ok" line, "# fail N" above 0,
 *  the kit runner's own line of a failed file, another runner's "N failed" or "N failing"); else setup: the command did not get as far as a test result. undefined: the run is green. */
const cause = (r) => (r.ok ? undefined : r.timedOut ? 'timeout' : /^\s*not ok \d|^# fail [1-9]|^✗ |(^|\s)[1-9]\d* (failed|failing)\b/m.test(r.out || '') ? 'test' : 'setup');

/** Everything the pace agent, the explain page and the stats need, from the events alone. now: for a flow still open. */
function summarize(events, now, writes) {
  // Only events with possible times count: after the start, in order, not in the future. A wait is clamped to the time since the
  // event before it (a turn ends after its last recorded step) and to the end of the wait before it, so no line can add waiting
  // the timeline does not allow. A file changed by hand is still not proof against a shell-capable agent: this makes it visible.
  const t = (e) => Date.parse(e.t); const limit = (now || Date.now()) + 60000; const ev = []; let rejected = 0; let prev = -Infinity; let waitEnd = -Infinity;
  const st0 = (events || []).find((e) => e.k === 'start'); const t0 = st0 ? t(st0) : -Infinity;
  for (const e0 of events || []) {
    const at = t(e0); if (!Number.isFinite(at) || at > limit || at < t0 || at < prev - 1000) { rejected += 1; continue; }
    let e = e0;
    if (e.k === 'wait') { const from = Math.max(Date.parse(e.from) || at, prev, waitEnd, t0); e = Object.assign({}, e, { ms: Math.max(0, at - from) }); waitEnd = at; }
    ev.push(e); prev = Math.max(prev, at);
  }
  const st = ev.find((e) => e.k === 'start');
  const end = ev.find((e) => e.k === 'end'); const last = ev.length ? t(ev[ev.length - 1]) : Date.now();
  const from = st ? t(st) : last; const to = end ? t(end) : Math.max(last, now || 0);
  const waits = ev.filter((e) => e.k === 'wait'); const waitMs = waits.reduce((n, e) => n + (e.ms || 0), 0);
  const phases = {}; let cur = st ? st.phase : null; let since = from;
  const close = (at) => { if (!cur) return; const p = phases[cur] = phases[cur] || { ms: 0, waitMs: 0, agents: 0, visits: 0 }; p.ms += Math.max(0, at - since); p.visits += 1; };
  for (const e of ev.filter((x) => x.k === 'phase')) { close(t(e)); cur = e.to; since = t(e); }
  close(to);
  for (const w of waits) if (phases[w.phase]) phases[w.phase].waitMs += w.ms || 0;
  for (const a of ev.filter((e) => e.k === 'agent')) if (phases[a.phase]) phases[a.phase].agents += 1;
  for (const p of Object.values(phases)) p.workMs = Math.max(0, p.ms - p.waitMs);
  const reviews = ev.filter((e) => e.k === 'review').map((e) => ({ round: e.round, lens: e.lens, result: e.result, findings: e.findings, ids: e.ids || [], titles: e.titles || [] }));
  const runs = ev.filter((e) => e.k === 'run').map((e) => Object.assign({ what: e.what, cmd: e.cmd, ms: e.ms, ok: e.ok }, whyOf(e.ok, e.why)));
  const agents = ev.filter((e) => e.k === 'agent').map((e) => ({ phase: e.phase, type: e.type }));
  const retro = ev.filter((e) => e.k === 'retro').reduce((a, e) => ({ kept: a.kept + (e.kept || 0), rolledBack: a.rolledBack + (e.rolledBack || 0) }), { kept: 0, rolledBack: 0 });
  const totalMs = Math.max(0, to - from);
  // Each task's own work time: from its task event to the next one, or to the first step into review, less the user's waits in it.
  const taskEv = ev.filter((e) => e.k === 'task'); const intoReview = ev.find((e) => e.k === 'phase' && e.to === 'review'); const taskMs = {};
  taskEv.forEach((e, i) => {
    const a = t(e); const nextAt = taskEv[i + 1] ? t(taskEv[i + 1]) : intoReview && t(intoReview) > a ? t(intoReview) : to; const b = Math.max(a, nextAt);
    const w = waits.filter((x) => t(x) > a && t(x) <= b).reduce((n, x) => n + (x.ms || 0), 0); taskMs[e.id] = (taskMs[e.id] || 0) + Math.max(0, b - a - w);
  });
  // Real findings: each finding of a FAIL round, against the writes until the next review event (the fix round) and the next record.
  const revEv = ev.filter((e) => e.k === 'review'); let real = 0; let judged = 0; const sev = {};
  // Per lens (decision 0020): rounds, findings by severity, round-1 against later rounds, and the review phase's work time shared equally by its records.
  const lenses = {}; const lens = (l) => (lenses[l] = lenses[l] || { rounds: 0, fail: 0, findings: 0, sev: {}, real: 0, judged: 0, reviewMs: 0, round1: 0, later: 0, afterPass: 0, critAfterPass: 0 });
  const share = revEv.length && phases.review ? phases.review.workMs / revEv.length : 0; const passedLens = new Set();
  for (const r of revEv) {
    const o = lens(r.lens); o.rounds += 1; o.findings += r.findings || 0; o.reviewMs += Math.round(share); if (r.result === 'FAIL') o.fail += 1; if (r.round > 1) o.later += r.findings || 0; else o.round1 += r.findings || 0;
    for (const it of r.items || []) if (it.sev) { sev[it.sev] = (sev[it.sev] || 0) + 1; o.sev[it.sev] = (o.sev[it.sev] || 0) + 1; }
    if (r.result === 'PASS') passedLens.add(r.lens); else if (passedLens.has(r.lens)) { o.afterPass += 1; if ((r.items || []).some((it) => it.sev === 'critical' || it.sev === 'high')) o.critAfterPass += 1; }
  }
  revEv.forEach((r, i) => {
    if (r.result !== 'FAIL') return; const next = revEv.slice(i + 1).find((x) => x.round > r.round); const until = next ? t(next) : to;
    const w = (writes || []).filter((x) => Date.parse(x.at) > t(r) && Date.parse(x.at) <= until && x.cls !== 'flow' && !/^\.flow\//.test(x.file));
    const stem = (p) => String(p).split('/').pop().replace(/\.(test|spec)\./, '.').replace(/\.[^.]+$/, '');
    for (const it of (r.items || []).filter((x) => !x.skipped)) {
      judged += 1; lens(r.lens).judged += 1;
      const named = it.files.some((f) => w.some((x) => x.file === f || x.file.endsWith('/' + f)));
      const listed = next && (next.fixed || []).some((x) => it.ids.includes(x) || it.files.includes(x));
      const tested = w.some((x) => L.isTestFile(x.file) && it.files.some((f) => stem(f) === stem(x.file))); // a test of a file it names
      if (named || tested || listed) { real += 1; lens(r.lens).real += 1; }
    }
  });
  // Escapes: defects found after a review passed, from sources independent of the builder.
  const lensPassed = new Set(); let lensFailAfterPass = 0;
  for (const r of revEv) { if (r.result === 'PASS') lensPassed.add(r.lens); else if (lensPassed.has(r.lens)) lensFailAfterPass += 1; }
  // Not counted: a red run after a passed review (no check runs between review and close, so it would always read 0) and CI red after
  // the flow (the kit does not see CI). A later bug flow on the same files is counted by flow-stats.js aggregate.
  const escapes = { lensFailAfterPass, reopened: ev.filter((e) => e.k === 'reopen').length };
  escapes.total = escapes.lensFailAfterPass + escapes.reopened;
  // Counted from now (LOGS): the plan critic's rounds (one per signed plan, its last record) and the planted bugs; null: not counted.
  const logs = (st && Array.isArray(st.logs) && st.logs) || []; const rounds = new Map();
  for (const e of ev.filter((x) => x.k === 'critic')) rounds.set(e.plan, e);
  const critic = logs.includes('critic') ? { rounds: rounds.size, findings: 0, sev: {} } : null;
  if (critic) for (const e of rounds.values()) { critic.findings += e.findings || 0; for (const [k, n] of Object.entries(e.sev || {})) critic.sev[k] = (critic.sev[k] || 0) + n; }
  const mut = ev.filter((e) => e.k === 'mutate');
  const mutate = logs.includes('mutate') ? { runs: mut.length, killed: mut.filter((e) => e.result === 'killed').length, survived: mut.filter((e) => e.result === 'survived').length, ms: mut.reduce((n, e) => n + (e.ms || 0), 0) } : null;
  // Rework: the fix round after a FAIL review (until the flow goes back into review, a later round, or on past the review) and the time
  // after a failed check (a failed verify run, until that check is green again). Overlaps count once; the user's waits in them do not.
  const spans = [];
  revEv.filter((r) => r.result === 'FAIL').forEach((r) => {
    const e = ev.slice(ev.indexOf(r) + 1).find((x) => (x.k === 'phase' && (x.to === 'review' || (x.from === 'review' && x.to !== 'build' && x.to !== 'work'))) || (x.k === 'review' && x.round > r.round));
    spans.push([t(r), e ? t(e) : to]);
  });
  ev.forEach((r, i) => {
    if (r.k !== 'run' || r.ok || !/^verify /.test(r.what || '')) return;
    const e = ev.slice(i + 1).find((x) => x.k === 'run' && x.what === r.what && x.ok); spans.push([t(r), e ? t(e) : to]);
  });
  const merged = []; for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) { const l = merged[merged.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else merged.push([a, Math.max(a, b)]); }
  const reworkMs = merged.reduce((n, [a, b]) => n + Math.max(0, b - a - waits.filter((x) => t(x) > a && t(x) <= b).reduce((m, x) => m + (x.ms || 0), 0)), 0);
  return { critic, mutate, comfort: comfort(ev, logs), rework: { ms: reworkMs, spans: merged }, type: st ? st.type : null, card: st ? st.card || null : null, started: st ? st.t : null, ended: end ? end.t : null, how: end ? end.how : null,
    totalMs, waitMs, workMs: Math.max(0, totalMs - waitMs), stops: waits.filter((w) => w.stop).length, phases, reviews,
    // A wait recorded before waits had a cause makes the list unknown (null), never empty.
    unplanned: waits.every((w) => w.cause) ? waits.filter((w) => !PLANNED.includes(w.cause)).map((w) => ({ step: w.phase, cause: w.cause, ms: w.ms || 0 })) : null,
    rounds: new Set(reviews.map((r) => r.round)).size, failRounds: new Set(reviews.filter((r) => r.result === 'FAIL').map((r) => r.round)).size,
    runs, testMs: runs.reduce((n, r) => n + (r.ms || 0), 0), agents, seals: ev.filter((e) => e.k === 'seal').length, retro,
    rejected, lenses, taskMs, findings: reviews.reduce((n, r) => n + (r.findings || 0), 0), realFindings: real, judgedFindings: judged, severity: sev, escapes,
    findingsPerReviewHour: phases.review && phases.review.workMs ? Math.round(reviews.reduce((n, r) => n + (r.findings || 0), 0) / (phases.review.workMs / 3600000) * 10) / 10 : null };
}
/** 1h40, 12m, 45s. */
function dur(ms) { const s = Math.round((ms || 0) / 1000); if (s < 60) return s + 's'; const m = Math.round(s / 60); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); }
/** The phase that took the most work time, as [name, ms], or null. */
const biggest = (s) => Object.entries(s.phases).sort((a, b) => b[1].workMs - a[1].workMs)[0] || null;
/** The one line of the explain page. sink: the pace record's first time sink, when there is one. */
function line(s, sink) {
  const b = biggest(s);
  return 'Work time ' + dur(s.workMs) + ' · waiting for you ' + dur(s.waitMs) + ' · review rounds ' + s.rounds + (s.failRounds ? ' (' + s.failRounds + ' FAIL)' : '') + ' · biggest sink: ' + (sink || (b ? L.LABEL[b[0]] + ' ' + dur(b[1].workMs) : 'none'));
}
/** Speed is never shown without the escape side: findings per review hour next to the escapes and the real findings. */
const qualityLine = (s) => 'Findings per review hour: ' + (s.findingsPerReviewHour === null ? 'n/a' : s.findingsPerReviewHour) + ' · real ' + s.realFindings + ' of ' + s.judgedFindings + ' fail-round findings · escapes ' + s.escapes.total + ' (lens failed after passing ' + s.escapes.lensFailAfterPass + ', user remarks at the explain stop ' + s.escapes.reopened + ')';
/** The short table of flow-state.js timeline. */
function table(s) {
  const rows = ['Work ' + dur(s.workMs) + ' · waiting for you ' + dur(s.waitMs) + ' (' + s.stops + ' stop' + (s.stops === 1 ? '' : 's') + ') · total ' + dur(s.totalMs) + (s.ended ? '' : ' · still open'), 'phase        work   wait   agents'];
  for (const [p, v] of Object.entries(s.phases)) rows.push((L.LABEL[p] || p).padEnd(12) + ' ' + dur(v.workMs).padEnd(6) + ' ' + dur(v.waitMs).padEnd(6) + ' ' + v.agents + (v.visits > 1 ? '   (' + v.visits + ' visits)' : ''));
  rows.push('Review rounds: ' + s.rounds + (s.failRounds ? ' (' + s.failRounds + ' FAIL)' : '') + (s.reviews.length ? ' — ' + s.reviews.map((r) => 'R' + r.round + ' ' + r.lens + ' ' + r.result + ' ' + r.findings + ' finding' + (r.findings === 1 ? '' : 's')).join(' · ') : ''));
  const slow = s.runs.slice().sort((a, b) => b.ms - a.ms)[0];
  rows.push('Test runs: ' + s.runs.length + (s.runs.length ? ' · ' + dur(s.testMs) + ' in all · slowest ' + slow.what + ' ' + dur(slow.ms) + ' (' + slow.cmd + ')' + ' · ' + s.runs.filter((r) => !r.ok && r.what !== 'red').length + ' failed' : ''));
  rows.push(qualityLine(s));
  if (s.seals) rows.push('Seal breaks: ' + s.seals);
  return rows.join('\n');
}
module.exports = { PAGES, MARKS, UNMARKED, WORDS_MAX, pageOf, authors, qualityLine, add, read, begin, onEvent, reviewRound, findingsOf, run, cause, summarize, history, dur, line, table, biggest, file, histFile, HISTORY };
