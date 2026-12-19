'use strict';
// Flow stats: one small analytics record per flow, kept in the PROJECT like its decision record and committed with the work:
// <paths.flowStats, default docs/flow-stats>/<date>-<slug>.json. Written by the engine from the timeline (flow-timeline.js), the
// firings log and the flow state, never typed by the agent: in retro with the decision record (flow-state.js decision), so the green
// full run that retro needs comes after it, again when the user closes it (same file, final numbers), and when the user stops the
// flow early ("flow stop": closed "stopped"; stats leave it out). v2 adds the unplanned stops, the way, the project (kind, languages,
// size) and the texts to learn from (texts(): the task line, the plan's title/why/how, the agreed lines, the decision draft, the
// result page's advice, the retro's lessons, the pace changes, each line capped at LINE_MAX). No prompt text, no file contents;
// reasons and commands are left out. usage: tokens and compactions read from the flow's session files (flow-usage.js), numbers
// and model names only. phases: per step its minutes, waits, visits, helper count, and (#86, stepsOf) its tokens (null: unknown), the
// model that wrote most of it, and its helpers as "type · model · effort" (a builder: its task's plan line). notes: whether each task left
// its notes line (flow-compact.js written), task ids only. loosened: the kinds of the things let through past a rule (flow-loose.js), never
// their files. value: what the
// flow gave against what it cost, per step (valueOf). comfort: per page the user read (questions, plan, result) its mark, size, wait and
// changes asked, the interview's rounds and unclear notes (the words of the marks and notes are in texts). setup: system, Claude Code
// version, checks. A record without a v2 field (or without usage, value, comfort or setup) reads as unknown, never as 0.
//   flow-state.js stats   aggregates over every record of the project (the pace agent and the weekly check read it).
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const L = require('./flow-lib'); const T = require('./flow-timeline'); const DEC = require('./flow-decisions');
const VERSION = 2; const TREND = 10; const TOP = 5;
// The record's parts (its folder, models, kit version, estimate, project, texts, comfort, setup, value): flow-stats-parts.js.
const { relDir, modelOf, stepsOf, kitVersion, estimateOf, projectOf, texts, comfortOf, setupOf, valueOf, value, agreedOf, changeOf } = require('./flow-stats-parts');
/** The blocks of this flow by rule id, from the guards' firings log (guards/firings.js), since the flow started. */
function blocks(dir, since) {
  const out = {}; let F; try { F = L.guard('firings'); } catch (e) { return out; }
  let text = ''; try { text = fs.readFileSync(F.filePath(dir), 'utf8'); } catch (e) { return out; }
  for (const l of text.split('\n')) { let e; try { e = JSON.parse(l); } catch (x) { continue; } if (e && e.outcome === 'blocked' && (!since || e.at >= since)) out[e.rule] = (out[e.rule] || 0) + 1; }
  return out;
}
/** The retro's verdict on this flow's blocks (.flow/HOOKS.json, retro.md step 7): per rule id, how many of its blocks helped (stopped
 *  a real mistake), were friction (the action was fine), or were a dead end (stopped the session for nothing). Counts only; the
 *  examples stay in .flow/RETRO.md. Missing or malformed: null. */
const VERDICTS = ['helped', 'friction', 'deadEnd'];
function hookVerdicts(dir) {
  const j = L.readJson(L.flowDir(dir) + '/HOOKS.json', null); if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const out = {};
  for (const [rule, v] of Object.entries(j)) { if (!v || typeof v !== 'object') continue; out[rule] = Object.fromEntries(VERDICTS.map((k) => [k, Number.isInteger(v[k]) && v[k] > 0 ? v[k] : 0])); }
  return out;
}
/** Hook value over some flows, per rule: blocks, and the retro verdicts where a flow judged them. */
function hookTable(recs) {
  const t = {};
  for (const r of recs) {
    for (const [rule, n] of Object.entries(r.blocks || {})) { const o = t[rule] = t[rule] || { blocks: 0, flows: 0, judged: 0, helped: 0, friction: 0, deadEnd: 0 }; o.blocks += n; o.flows++; }
    for (const [rule, v] of Object.entries(r.hooks || {})) { const o = t[rule] = t[rule] || { blocks: 0, flows: 0, judged: 0, helped: 0, friction: 0, deadEnd: 0 }; o.judged++; for (const k of VERDICTS) o[k] += v[k] || 0; }
  }
  return t;
}
/** The always-loaded and per-turn cost now (guards/context.js), or null when it cannot be measured. */
function cost(root) { try { const m = L.guard('context').measure(root).totals; return { alwaysLoaded: m.total, perTurn: m.hookFlow }; } catch (e) { return null; } }
const LAST_FLOWS = 20;
/** The weekly value analysis (decision 0020): proposals from the lens table, per change type with at least MIN_FLOWS flows. Never applied here.
 *  A lens with a critical escape in the last 20 flows is never proposed for lowering; adding depth goes to the evals gate like any change. */
function valueReport(all) {
  const recs = finished(all);
  const recent = lensRows(recs.slice(-LAST_FLOWS)).rows; const prot = Object.keys(recent).filter((l) => recent[l].criticalEscapes > 0).sort();
  const unattributed = lensRows(recs.slice(-LAST_FLOWS)).unattributed; // escapes no lens owns (a later bug flow with no category, the user's words at explain)
  const proposals = []; const tooFew = [];
  for (const [type, g] of Object.entries(lensTable(recs).byType)) {
    if (!g.enough) { tooFew.push(type + ' ' + g.n); continue; }
    for (const l of Object.keys(g.lenses).sort()) {
      const o = g.lenses[l]; const at = l + ' on ' + type + ' (N=' + o.n + ')';
      if (o.criticalEscapes > 0) proposals.push({ type, lens: l, action: 'add', why: o.criticalEscapes + ' critical/high escape' + (o.criticalEscapes === 1 ? '' : 's') + ' got past this lens: more depth (a round, a second reader)', at });
      else if (o.marginal && o.marginal.ratio !== null && o.marginal.ratio >= 1) proposals.push({ type, lens: l, action: 'add', why: 'later rounds find as much as round 1 (' + o.marginal.ratio + 'x): the first round stops too early', at });
      else if (!unattributed && o.n >= MIN_FLOWS && o.critMajor === 0 && o.escapes === 0 && !prot.includes(l)) proposals.push({ type, lens: l, action: 'lower', why: 'no critical or high finding in ' + o.n + ' flows and no escapes: a candidate for less depth', at });
    }
  }
  const hooks = hookTable(recs.slice(-LAST_FLOWS));
  for (const [rule, o] of Object.entries(hooks).sort()) {
    const cost = o.friction + o.deadEnd;
    if (o.judged >= 3 && cost > o.helped) proposals.push({ type: 'any', lens: 'hook ' + rule, action: 'loosen', why: cost + ' of its judged blocks were friction or a dead end, ' + o.helped + ' helped: give it a way on the agent takes alone, or record instead of block', at: 'hook ' + rule + ' (judged in ' + o.judged + ' flows)' });
  }
  return { applied: false, proposals, unattributed, protected: prot, tooFew, min: MIN_FLOWS, last: LAST_FLOWS };
}
function valueText(v) {
  const l = ['Value report (proposals only: the owner decides; the evals gate checks any change; nothing is applied here)'];
  for (const p of v.proposals) l.push('PROPOSE ' + p.action + ': ' + p.at + ': ' + p.why);
  if (!v.proposals.length) l.push('No change proposed.');
  if (v.unattributed) l.push('No lowering proposed: ' + v.unattributed + ' escape(s) in the last ' + v.last + ' flows no lens owns, so no lens can be cleared');
  if (v.protected.length) l.push('Never proposed for lowering (a critical escape in the last ' + v.last + ' flows): ' + v.protected.join(', '));
  if (v.tooFew.length) l.push('No conclusion for ' + v.tooFew.join(', ') + ': too few flows (needs ' + v.min + ' per change type)');
  return l.join('\n');
}
/** The record of one flow. root: the home or repo (its .claude/), dir: the project. */
function build(dir, root, state, now) {
  const s = T.summarize(T.read(dir), now, T.authors(dir));
  const lens = s.lenses; // per lens: rounds, fail, findings, sev, real, judged, reviewMs, round1, later, afterPass, critAfterPass
  const cats = {}; for (const r of s.reviews) for (const id of r.ids) cats[id] = (cats[id] || 0) + 1;
  const models = {}; for (const a of s.agents) { const k = (a.type || 'unknown') + ' · ' + modelOf(root, a.type); models[k] = (models[k] || 0) + 1; }
  const FU = require('./flow-usage'); const sessions = FU.read(dir, now); const usage = sessions && FU.usage(sessions, dir, state); // the session files, read once
  const step = stepsOf(dir, root, usage, T.read(dir)); // per step: tokens, model, helpers (#86)
  const inRework = (m) => { const at = Date.parse(m.at); return s.rework.spans.some(([a, b]) => at >= a && at < b); };
  const rework = s.started ? { ms: s.rework.ms, tokens: sessions ? FU.sum(sessions.msgs.filter(inRework)) : null } : null;
  const LO = require('./flow-loose'); const LET = LO.KINDS.map((k) => k[0]);
  const rec = {
    v: VERSION, date: (state.started || new Date().toISOString()).slice(0, 10), type: state.type, card: state.card ? { id: state.card.id, tier: state.card.tier } : null,
    mode: require('./flow-mode').mode(state), closed: state.done ? 'done' : state.stopped ? 'stopped' : 'open', way: LO.way(), project: projectOf(dir),
    workMs: s.workMs, waitMs: s.waitMs, totalMs: s.totalMs, stops: s.stops, unplanned: s.unplanned, // [{ step, cause, ms }]; null: a wait with no cause (unknown)
    phases: Object.fromEntries(Object.entries(s.phases).map(([p, v]) => [p, Object.assign({ workMs: v.workMs, waitMs: v.waitMs, visits: v.visits, agents: v.agents }, step(p))])),
    reviews: { rounds: s.rounds, failRounds: s.failRounds, byLens: lens }, findingCategories: cats,
    findings: { total: s.findings, real: s.realFindings, judged: s.judgedFindings, severity: s.severity, perReviewHour: s.findingsPerReviewHour }, escapes: s.escapes,
    files: Array.from(new Set((state.tasks || []).flatMap((t) => (t.files || []).concat(t.tests || [])))).slice(0, 40), // paths only: a later bug flow on them is an escape
    estimate: estimateOf(state, s, T.authors(dir)),
    runs: s.runs.map((r) => Object.assign({ what: r.what, ms: r.ms, ok: r.ok }, r.why ? { why: r.why } : {})), testMs: s.testMs, // why: a failed gate run's cause (timeout, test, setup)
    agents: { count: s.agents.length, models }, pace: { none: !!(state.pace && state.pace.none), by: require('./flow-pace').writer(dir) }, retro: s.retro, sealBreaks: s.seals, blocks: blocks(dir, state.started), hooks: hookVerdicts(dir),
    cost: state.statsCost || null, kit: kitVersion(root, state), texts: texts(dir, state),
    usage, // tokens and compactions from the session files; null: none noted (unknown)
    loosened: (Array.isArray(state.loosened) ? state.loosened : []).map((x) => ({ kind: LET.includes(x && x.kind) ? x.kind : 'other' })), // things let through past a rule (flow-loose.js): their kinds only
    notes: require('./flow-compact').written(dir, state), // which tasks left their notes line in .flow/NOTES.md: { of, written, missing } (ids only)
    comfort: comfortOf(dir, s.comfort), // per page: the user's mark, size, wait, changes asked; the interview's rounds and unclear notes
    setup: setupOf(dir), // system, Claude Code version, checks; the kit and the tier are above (kit, card.tier)
  };
  rec.value = valueOf(rec, { critic: s.critic, mutate: s.mutate, rework, agreed: agreedOf(dir), change: changeOf(dir, state) });
  return rec;
}
/** Writes (or rewrites) the flow's record; returns its project-relative path. The file name is chosen once and kept in the state. */
function write(dir, root, state, now) {
  const rel = state.statsFile || relDir(dir) + '/' + (state.started || new Date().toISOString()).slice(0, 10) + '-' + DEC.slug(state.task || 'flow', 50, 'flow');
  let name = rel; if (!state.statsFile) for (let i = 2; fs.existsSync(path.join(dir, name + '.json')); i++) name = rel + '-' + i;
  const file = state.statsFile || name + '.json';
  if (state.statsCost === undefined) state.statsCost = cost(root); // measured once (it runs the hooks), at the first write
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  const text = JSON.stringify(privateRecord(build(dir, root, state, now)), null, 1) + '\n'; // the owner's typed words as sha256 (committed; the local log keeps them)
  fs.writeFileSync(path.join(dir, file), text);
  state.statsFile = file; state.statsHash = hashOf(text); // the hash lives in the out-of-repo state: checked at close
  try { const lg = ledger(dir); lg[path.posix.basename(file)] = state.statsHash; fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(ledgerPath(dir), JSON.stringify(lg)); } catch (e) { /* the record is still checked at close */ }
  return file;
}
/** write, with the engine's own write accepted by the seals (accept: flow-seal.js accept). The file, or null (said on stderr, or to
 *  say(text): flow-state.js gives its own, so the line lands with the command's other output). */
function writeKept(dir, root, state, accept, say) {
  try { const sf = write(dir, root, state); accept(dir, [sf]); return sf; } catch (e) { (say || ((t) => process.stderr.write(t)))('[flow-state] the stats record could not be written: ' + String(e.message || e).split('\n')[0] + '\n'); return null; }
}
/** The record written at STATE decision names the pace as it was then; once the pace is set (pace --none, or PACE.md accepted at the
 *  retro gate) it is rewritten when its pace field differs, so the record is true. The file when rewritten, else null. */
function syncPace(dir, root, state, accept, say) {
  if (!state.statsFile) return null; const rec = L.readJson(path.join(dir, state.statsFile), null);
  const want = { none: !!(state.pace && state.pace.none), by: require('./flow-pace').writer(dir) };
  return rec && JSON.stringify(rec.pace) === JSON.stringify(want) ? null : writeKept(dir, root, state, accept, say);
}
// An auto run kept in the project (auto mode's STATE auto-ok, flow-approve.js result): docs/flow-runs/<id>/ with result.html (the
// explain page as built) and log.jsonl (the timeline's events, then the stats record). <id>: the stats record's name, else date-slug.
const RUNS = 'docs/flow-runs';
const runRel = (state) => RUNS + '/' + (state.statsFile ? path.posix.basename(state.statsFile, '.json') : (state.started || new Date().toISOString()).slice(0, 10) + '-' + DEC.slug(state.task || 'flow', 50, 'flow'));
// The owner's typed words never reach the committed run folder (the repo is public; issue 128): each becomes "sha256:<hex>" of the
// words, which still matches the receipt kept out of the repo. The result page's receipt quotes (<q>, escaped by the page builder),
// the log's page-mark words and unclear notes, and the same texts in the stats record; the local log keeps the words.
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'" };
const sha256 = (t) => 'sha256:' + crypto.createHash('sha256').update(String(t)).digest('hex');
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }; // the page builder's escaping (parts/index.js esc)
/** The page with the receipt quotes, and every plan change the supervisor took from the owner's words (its log, out of the repo), as sha256. */
function privatePage(html, dir) {
  const quotes = [];
  let out = html.replace(/<q>([\s\S]*?)<\/q>/g, (m, q) => { const t = q.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (e) => ENT[e]); quotes.push(t); return '<q>' + sha256(t) + '</q>'; });
  let said = [];
  try { said = require('./flow-supervisor').list(dir).filter((x) => x.kind === 'replan' && typeof x.what === 'string' && x.what.trim()).map((x) => x.what); } catch (e) { /* no supervisor log */ }
  // Only in place, never a bare match elsewhere (a quote "1" or "ok" is also in dates, styles and ids): a receipt's quote as a whole
  // string of the page's JSON (parts/result-items.js safeJson), a plan change right after its label, in JSON, escaped HTML or as typed.
  const asJson = (w) => JSON.stringify(w).slice(1, -1).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ' ');
  for (const t of quotes.filter((x) => x.trim())) out = out.split('"' + asJson(t) + '"').join('"' + sha256(t) + '"');
  const LABEL = 'Plan change, your words: '; // parts/result-items.js SVK.replan
  for (const w of said) for (const form of [asJson(w), w.replace(/[&<>"']/g, (c) => ESC[c]), w]) out = out.split(LABEL + form).join(LABEL + sha256(w));
  // The page-mark words and unclear notes the flow kept (its timeline, out of the repo): the reporting panel copies them, so they go
  // wherever the page carries them, as kept and as the timeline summary shortens them. Under 8 characters they are no sentence of the
  // owner's and could match the page's own text (a date, a class), so they stay.
  const typed = [];
  for (const e of T.read(dir)) for (const k of SAID) if (typeof e[k] === 'string' && e[k].trim()) typed.push(e[k], e[k].replace(/\s+/g, ' ').trim().slice(0, T.WORDS_MAX));
  for (const w of [...new Set(typed)].filter((x) => x.length >= 8).sort((a, b) => b.length - a.length)) {
    for (const form of [asJson(w), w.replace(/[&<>"']/g, (c) => ESC[c]), w]) out = out.split(form).join(sha256(w));
  }
  return out;
}
const SAID = ['words', 'unclear'];
const HASHED = /^sha256:[0-9a-f]{64}$/; // already kept as its hash: never hashed twice
const hashed = (v) => (typeof v === 'string' && v ? (HASHED.test(v) ? v : sha256(v)) : Array.isArray(v) ? v.map(hashed) : v);
const privateEvent = (e) => { const o = Object.assign({}, e); for (const k of SAID) o[k] = hashed(o[k]); for (const k of SAID) if (o[k] === undefined) delete o[k]; return o; };
const privateRecord = (r) => (r && r.texts ? Object.assign({}, r, { texts: Object.assign({}, r.texts, { marks: hashed(r.texts.marks), unclear: hashed(r.texts.unclear) }) }) : r);
// A repo with the facts scan (src/scripts/facts-scan.js, #150) keeps no private fact in the run folder: what the scan finds (minus its
// allowlist, at the file's final path) becomes [private], only the matched word (a Hebrew run is one hit; an embedded image is no text);
// a file that still fails is not kept, and is named in state.runDropped. The kept page is build-page's English copy of the live
// explain.html (.flow/explain-kept.html, #149), only while its stamp is that page's sha1.
function factsOf(dir) {
  const file = path.join(dir, 'src', 'scripts', 'facts-scan.js');
  if (!fs.existsSync(file)) return null;
  const a = L.readJson(path.join(dir, 'src', 'scripts', 'facts-allow.json'), {});
  return { F: require(file), allow: Array.isArray(a) ? a : (a && a.allow) || [] };
}
const IMAGE = /(data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+)/; // split() keeps each image as an odd piece
const HEBREW_RUN = /[\u0590-\u05FF]+(?:\s+[\u0590-\u05FF]+)*/g;
function redact(S, file, text, put) {
  const lines = text.split('\n');
  for (const h of S.F.scanText(file, text, S.allow, null, true)) {
    const re = h.pattern === 'hebrew' ? HEBREW_RUN : new RegExp(S.F.PATTERNS.find((p) => p.name === h.pattern).re.source, 'gi');
    lines[h.line - 1] = lines[h.line - 1].split(IMAGE).map((s, i) => (i % 2 ? s : s.replace(re, put))).join('');
  }
  return lines.join('\n');
}
const deep = (v, f) => (typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => deep(x, f))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f)])) : v);
const KEPT_STAMP = /^<!-- kept copy of explain\.html sha1:([0-9a-f]{40}) -->\n/;
function keptPage(fd, live) {
  let t;
  try { t = fs.readFileSync(path.join(fd, 'explain-kept.html'), 'utf8'); } catch (e) { return null; }
  const m = KEPT_STAMP.exec(t);
  return m && m[1] === crypto.createHash('sha1').update(live).digest('hex') ? t.slice(m[0].length) : null;
}
/** The files of a run folder that were written: result.html and log.jsonl, minus what the scan dropped (state.runDropped). */
const runFiles = (state) => ['result.html', 'log.jsonl'].filter((f) => !(state.runDropped || []).some((x) => x.file === f));
/** Whether ship writes the run folder again: none yet, a kept file missing, or a file was dropped (a rebuilt explain page may keep it now). */
const runStale = (dir, state) => !state.runDir || (state.runDropped || []).length > 0 || runFiles(state).some((f) => !fs.existsSync(path.join(dir, state.runDir, f)));
/** "Result page: <dir>/result.html · log: <dir>/log.jsonl", a dropped file named as not kept, with why (ship, auto-ok). */
const runLine = (state) => runFiles(state).map((f) => (f === 'log.jsonl' ? 'log: ' : 'Result page: ') + state.runDir + '/' + f)
  .concat((state.runDropped || []).map((x) => x.file + ' not kept: ' + x.why)).join(' · ');
/** Writes the run's folder; returns it, project-relative (state.runDropped: the files not kept, with why). Throws when it cannot be
 *  written, or when the page or the log holds a secret (the folder is committed and pushed: the engine writes it with fs, so the
 *  Write-tool secrets rule never sees it). Nothing is kept then. */
function writeRun(dir, state) {
  const S = factsOf(dir);
  let rel = runRel(state);
  if (S) rel = path.posix.dirname(rel) + '/' + redact(S, rel, path.posix.basename(rel), 'private');
  const d = path.join(dir, rel);
  const live = fs.readFileSync(path.join(L.flowDir(dir), 'explain.html'), 'utf8');
  const dropped = [];
  let page = S ? keptPage(L.flowDir(dir), live) : live;
  if (page === null) dropped.push({ file: 'result.html', why: 'no English kept copy of this explain page (.flow/explain-kept.html missing or stale): rebuild the explain page' });
  else page = privatePage(page, dir);
  const clean = (f) => (S ? (t) => redact(S, rel + '/' + f, t, '[private]') : (t) => t);
  const lines = T.read(dir).map((e) => JSON.stringify(deep(privateEvent(e), clean('log.jsonl'))));
  const rec = privateRecord(state.statsFile ? L.readJson(path.join(dir, state.statsFile), null) : null);
  if (rec) lines.push(JSON.stringify(deep({ k: 'stats', file: state.statsFile, record: rec }, clean('log.jsonl'))));
  const files = [['result.html', page === null ? null : clean('result.html')(page)], ['log.jsonl', lines.join('\n') + '\n']].filter((x) => x[1] !== null);
  const kept = files.filter(([f, t]) => {
    const left = S ? S.F.scanText(rel + '/' + f, t, S.allow, null, false) : [];
    if (left.length) dropped.push({ file: f, why: 'still fails the facts scan after redaction (' + left[0].pattern + (left[0].line ? ', line ' + left[0].line : ', file name') + ')' });
    return !left.length;
  });
  const secret = kept.map(([f, t]) => [f, L.guard('secrets').kindOf(t)]).find((x) => x[1]);
  if (secret) { fs.rmSync(d, { recursive: true, force: true }); throw new Error('the result of this run holds ' + secret[1] + ' (' + secret[0] + '): it is not written into docs/flow-runs. Take it out of the explain page or the log (rebuild the page), then ship again'); }
  state.runDropped = dropped;
  if (!kept.length) { fs.rmSync(d, { recursive: true, force: true }); return rel; }
  fs.mkdirSync(d, { recursive: true });
  for (const f of ['result.html', 'log.jsonl']) { const k = kept.find((x) => x[0] === f); if (k) fs.writeFileSync(path.join(d, f), k[1]); else fs.rmSync(path.join(d, f), { force: true }); }
  return rel;
}
const hashOf = (text) => crypto.createHash('sha1').update(String(text).replace(/\r\n/g, '\n')).digest('hex');
/** Why the record on disk is not the one the engine wrote (hand-edited, deleted), or null. */
function tampered(dir, state) {
  if (!state.statsFile || !state.statsHash) return null; let text = null; try { text = fs.readFileSync(path.join(dir, state.statsFile), 'utf8'); } catch (e) { text = null; }
  if (text !== null && hashOf(text) === state.statsHash) return null;
  return 'the flow stats record ' + state.statsFile + (text === null ? ' is gone' : ' was changed after the engine wrote it') + ': its numbers come from the timeline only, never by hand. Rewrite it from the timeline: flow-state.js stats --rewrite';
}
// The ledger: the hash of every record the engine wrote for this project, kept out of the repo (~/.claude/flow-state/). stats counts
// only records that match it, and names the rest: one changed later (a checkout of an old version, a script) or one this machine's
// engine never wrote (made up, or written on another machine). Tamper-evident against edits that leave the ledger alone, no more: the
// ledger is a plain sha1 file, so an agent with shell access between flows (a disguised node -e the guard cannot read) can rewrite both.
const ledgerPath = (dir) => L.statePath(dir).replace(/\.json$/, '.stats-ledger.json');
const ledger = (dir) => { const l = L.readJson(ledgerPath(dir), {}); return l && typeof l === 'object' && !Array.isArray(l) ? l : {}; };
/** { recs, skipped: [{ file, why }] }: the records the ledger vouches for. */
function verified(dir) {
  const lg = ledger(dir); const d = path.join(dir, relDir(dir)); const recs = []; const skipped = [];
  for (const r of list(dir)) {
    const text = (() => { try { return fs.readFileSync(path.join(d, r.file), 'utf8'); } catch (e) { return ''; } })();
    if (!lg[r.file]) skipped.push({ file: r.file, why: 'not in this machine\'s ledger' });
    else if (lg[r.file] !== hashOf(text)) skipped.push({ file: r.file, why: 'changed after the engine wrote it' });
    else recs.push(r);
  }
  return { recs, skipped };
}
/** Every record of the project, oldest first. */
function list(dir) {
  const d = path.join(dir, relDir(dir)); let names = []; try { names = fs.readdirSync(d).filter((f) => /^\d{4}-\d{2}-\d{2}-.*\.json$/.test(f)).sort(); } catch (e) { return []; }
  return names.map((f) => { try { return Object.assign(JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')), { file: f }); } catch (e) { return null; } }).filter(Boolean);
}
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
/** The records of finished flows: one the user stopped early is left out, so it does not skew the medians. */
const finished = (recs) => recs.filter((r) => r.closed !== 'stopped');
/** Conclusions-ready aggregates over the records of finished flows. */
function aggregate(all) {
  const recs = finished(all); const known = recs.filter((r) => Array.isArray(r.unplanned)); // an older record has no unplanned list: unknown, never 0
  const by = (key) => { const g = {}; for (const r of recs) { const k = key(r); if (k) (g[k] = g[k] || []).push(r.workMs || 0); } return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, { n: v.length, medianWorkMs: median(v) }])); };
  const cats = {}; for (const r of recs) for (const [k, n] of Object.entries(r.findingCategories || {})) cats[k] = (cats[k] || 0) + n;
  const phase = {}; for (const r of recs) for (const [p, v] of Object.entries(r.phases || {})) phase[p] = (phase[p] || 0) + (v.workMs || 0);
  const work = recs.reduce((n, r) => n + (r.workMs || 0), 0); const test = recs.reduce((n, r) => n + (r.testMs || 0), 0);
  const last = recs.slice(-TREND); const half = Math.floor(last.length / 2);
  const trend = last.length >= 4 ? { earlierMedianWorkMs: median(last.slice(0, half).map((r) => r.workMs || 0)), laterMedianWorkMs: median(last.slice(half).map((r) => r.workMs || 0)) } : null;
  // An escape of a flow: a later bug flow on its files, plus what its own record counted (a lens failing
  // after passing, user remarks at the explain stop).
  const later = recs.map((r, i) => recs.slice(i + 1).filter((b) => b.type === 'bug' && (b.files || []).some((x) => (r.files || []).includes(x))).length);
  const escapes = recs.reduce((n, r, i) => n + ((r.escapes && r.escapes.total) || 0) + later[i], 0);
  const findings = recs.reduce((n, r) => n + ((r.findings && r.findings.total) || 0), 0); const real = recs.reduce((n, r) => n + ((r.findings && r.findings.real) || 0), 0); const judged = recs.reduce((n, r) => n + ((r.findings && r.findings.judged) || 0), 0);
  const reviewMs = recs.reduce((n, r) => n + ((r.phases && r.phases.review && r.phases.review.workMs) || 0), 0);
  return {
    escapes, laterBugFlows: later.reduce((a, b) => a + b, 0), findings, real, judged, findingsPerReviewHour: reviewMs ? Math.round(findings / (reviewMs / 3600000) * 10) / 10 : null,
    lensTable: lensTable(recs), hookTable: hookTable(recs), estimates: estimates(recs), redFirst: redFirstShare(recs),
    flows: recs.length, stopped: all.length - recs.length, byType: by((r) => r.type), byTier: by((r) => r.card && r.card.tier),
    unplanned: { total: known.length ? known.reduce((n, r) => n + r.unplanned.length, 0) : null, flows: known.length, unknown: recs.length - known.length },
    byKind: by((r) => (r.project && r.project.kind) || 'unknown'), byWay: by((r) => r.way || 'unknown'),
    paceNoneShare: recs.length ? recs.filter((r) => r.pace && r.pace.none).length / recs.length : 0, paceByMain: recs.filter((r) => r.pace && r.pace.by === 'main').length,
    failRoundShare: recs.length ? recs.filter((r) => r.reviews && r.reviews.failRounds > 0).length / recs.length : 0,
    topCategories: Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, TOP),
    slowestPhase: Object.entries(phase).sort((a, b) => b[1] - a[1])[0] || null,
    perStep: perStep(recs), testShare: work ? test / work : 0, trend, last: last.map((r) => ({ file: r.file, type: r.type, workMs: r.workMs })),
    ...sums(recs),
  };
}
/** Per step over the flows (#86): work minutes, and tokens only from the flows that have them (the step's own, else an older record's
 *  usage.byStep); a flow with no token data adds nothing, never 0. */
function perStep(recs) {
  const o = {};
  for (const r of recs) for (const [p, v] of Object.entries(r.phases || {})) {
    const x = o[p] = o[p] || { workMs: 0, flows: 0, tokens: { flows: 0, io: 0, cache: 0 } };
    x.workMs += (v && v.workMs) || 0;
    x.flows++;
    const t = v && v.tokens && typeof v.tokens === 'object' ? v.tokens : r.usage && r.usage.byStep && r.usage.byStep[p];
    if (t && typeof t === 'object') { x.tokens.flows++; x.tokens.io += (Number(t.input) || 0) + (Number(t.output) || 0); x.tokens.cache += (Number(t.cacheRead) || 0) + (Number(t.cacheWrite) || 0); }
  }
  return o;
}
const stepLine = (o) => 'Per step (all flows): ' + (Object.entries(o).map(([p, x]) => (L.LABEL[p] || p) + ' ' + T.dur(x.workMs) + ', ' + (x.tokens.flows ? x.tokens.io + ' input+output tokens in ' + x.tokens.flows + ' of ' + x.flows + ' flow' + (x.flows === 1 ? '' : 's') : 'tokens unknown')).join(' · ') || 'none');
/** Four sums over the flows (issue 29): tokens (records with usage), why failed runs failed, the kinds of things let through past a
 *  rule, and the user's marks per page. Each counts only records that carry the field; an older record adds nothing. */
function sums(recs) {
  const tokens = { flows: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }; const causes = { timeout: 0, test: 0, setup: 0, none: 0 }; const letThrough = {}; const pages = {};
  for (const r of recs) {
    const t = r.usage && r.usage.total; if (t && typeof t === 'object') { tokens.flows++; for (const k of ['input', 'output', 'cacheRead', 'cacheWrite']) tokens[k] += Number(t[k]) || 0; }
    for (const x of Array.isArray(r.runs) ? r.runs : []) if (x && !x.ok && x.what !== 'red') causes[x.why in causes && x.why !== 'none' ? x.why : 'none']++;
    for (const x of Array.isArray(r.loosened) ? r.loosened : []) if (x && x.kind) letThrough[x.kind] = (letThrough[x.kind] || 0) + 1;
    const ps = r.comfort && r.comfort.pages; if (ps && typeof ps === 'object') for (const [p, v] of Object.entries(ps)) { const m = (v && v.mark) || 'not marked'; const o = pages[p] || (pages[p] = {}); o[m] = (o[m] || 0) + 1; }
  }
  return { tokens, causes, letThrough, pages };
}
const MIN_FLOWS = 8; const SEVS = ['critical', 'high', 'medium', 'low']; const PREFIX = { code: 'code', sec: 'security', page: 'page' }; // a finding category's prefix names the lens that owns it
const medF = (a) => { if (!a.length) return null; const x = a.slice().sort((p, q) => p - q); const m = Math.floor(x.length / 2); return Math.round((x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2) * 100) / 100; };
/** Value of each lens over some flows: rows by lens, and the escapes no lens owns (the user's words at explain, a later bug flow with no known category). */
function lensRows(recs) {
  const rows = {}; let unattributed = 0;
  const row = (l) => (rows[l] = rows[l] || { n: 0, rounds: 0, fail: 0, reviewMs: 0, findings: 0, sev: { critical: 0, high: 0, medium: 0, low: 0 }, confirmed: 0, judged: 0, escapes: 0, criticalEscapes: 0, noSeverity: 0, round1Findings: 0, laterRounds: 0, laterFindings: 0 });
  recs.forEach((r, i) => {
    const by = (r.reviews && r.reviews.byLens) || {};
    for (const [l, x] of Object.entries(by)) {
      const o = row(l); o.n += 1; o.rounds += x.rounds || 0; o.fail += x.fail || 0; o.reviewMs += x.reviewMs || 0; o.findings += x.findings || 0; o.confirmed += x.real || 0; o.judged += x.judged || 0;
      for (const k of SEVS) o.sev[k] += (x.sev && x.sev[k]) || 0;
      o.noSeverity += Math.max(0, (x.findings || 0) - SEVS.reduce((n, k) => n + ((x.sev && x.sev[k]) || 0), 0)); o.escapes += x.afterPass || 0; o.criticalEscapes += x.critAfterPass || 0; o.round1Findings += x.round1 || 0; o.laterRounds += Math.max(0, (x.rounds || 0) - 1); o.laterFindings += x.later || 0;
    }
    unattributed += (r.escapes && r.escapes.reopened) || 0;
    // A later bug flow on the same files is a defect that got past review. A category of its own ("sec-input") names the lens that should have seen it;
    // none: it is counted, owned by no lens. It counts as critical: it was real enough to need its own flow.
    for (const b of recs.slice(i + 1).filter((x) => x.type === 'bug' && (x.files || []).some((f) => (r.files || []).includes(f)))) {
      const owners = Array.from(new Set(Object.keys(b.findingCategories || {}).map((c) => PREFIX[c.split('-')[0]]).filter((l) => l && by[l])));
      if (!owners.length) unattributed += 1; for (const l of owners) { row(l).escapes += 1; row(l).criticalEscapes += 1; }
    }
  });
  for (const o of Object.values(rows)) {
    o.critMajor = o.sev.critical + o.sev.high; o.yieldPerHour = o.reviewMs ? Math.round(o.critMajor / (o.reviewMs / 3600000) * 10) / 10 : null; o.confirmedRate = o.judged ? o.confirmed / o.judged : null;
    o.marginal = o.laterRounds ? { laterRounds: o.laterRounds, laterFindings: o.laterFindings, ratio: o.round1Findings ? Math.round((o.laterFindings / o.laterRounds) / (o.round1Findings / o.n) * 100) / 100 : null } : null;
  }
  return { rows, unattributed };
}
function lensTable(recs) {
  const all = lensRows(recs); const byType = {}; const types = {}; for (const r of recs) if (r.type) (types[r.type] = types[r.type] || []).push(r);
  for (const [k, g] of Object.entries(types)) byType[k] = { n: g.length, enough: g.length >= MIN_FLOWS, lenses: lensRows(g).rows };
  return { min: MIN_FLOWS, all: all.rows, unattributedEscapes: all.unattributed, byType };
}
/** The planner's estimate against what it took: median actual/estimate for the whole job and per task. */
function estimates(recs) {
  const withE = recs.filter((r) => r.estimate && r.estimate.totalMin > 0 && r.estimate.actualMin > 0); const tasks = withE.flatMap((r) => r.estimate.tasks || []).filter((t) => t.estimateMin > 0 && t.actualMin > 0);
  return { flows: withE.length, medianRatio: medF(withE.map((r) => r.estimate.actualMin / r.estimate.totalMin)), tasks: tasks.length, taskMedianRatio: medF(tasks.map((t) => t.actualMin / t.estimateMin)), flowsWithout: recs.length - withE.length };
}
const redFirstShare = (recs) => { const t = recs.flatMap((r) => (r.estimate && r.estimate.tasks) || []).filter((x) => typeof x.redFirst === 'boolean'); return { tasks: t.length, first: t.filter((x) => x.redFirst).length }; };
const pct = (x) => Math.round(x * 100) + '%';
/** The lens table as lines: every number with its N, and per change type whether there are enough flows to conclude. */
function lensText(t) {
  const names = Object.keys(t.all).sort(); if (!names.length) return ['Lens value: no review rounds recorded yet'];
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  return ['Lens value (N = flows that ran the lens; no conclusion under ' + t.min + ' flows per change type):'].concat(names.map((l) => { const o = t.all[l];
    return '  ' + l + ': N=' + o.n + ' · rounds ' + o.rounds + ' · review ' + T.dur(o.reviewMs) + ' · findings ' + o.findings + ' (' + SEVS.map((k) => k + ' ' + o.sev[k]).join(', ') + ') · confirmed ' + o.confirmed + ' of ' + o.judged + ' · escapes ' + o.escapes + ' (critical/high ' + o.criticalEscapes + ') · no severity ' + o.noSeverity + ' · critical+high per review hour ' + (o.yieldPerHour === null ? 'n/a' : o.yieldPerHour); }),
  ['Change types: ' + (Object.entries(t.byType).map(([k, v]) => k + ' ' + plural(v.n, 'flow') + (v.enough ? ' (enough to conclude)' : ' (too few: needs ' + t.min + ')')).join(' · ') || 'none') + (t.unattributedEscapes ? ' · escapes no lens owns ' + t.unattributedEscapes : '')]);
}
/** The aggregates as short lines. */
/** One line per hook rule that blocked: blocks, and the retro verdicts (helped / friction / dead end) where judged. */
function hookText(t) {
  const rows = Object.entries(t || {}).sort((a, b) => b[1].blocks - a[1].blocks);
  if (!rows.length) return ['Hook blocks: none'];
  return ['Hook blocks (helped / friction / dead end, from the retro verdicts):'].concat(rows.map(([rule, o]) => '  ' + rule + ': ' + o.blocks + ' in ' + o.flows + ' flow' + (o.flows === 1 ? '' : 's') + (o.judged ? ' · ' + o.helped + ' / ' + o.friction + ' / ' + o.deadEnd + ' (judged in ' + o.judged + ')' : ' · not judged yet')));
}
function text(a) {
  if (!a.flows) return 'No flow stats yet (docs/flow-stats/ is empty).';
  const grp = (g) => Object.entries(g).map(([k, v]) => k + ' ' + T.dur(v.medianWorkMs) + ' (' + v.n + ')').join(' · ') || 'none';
  const u = a.unplanned; const older = (n) => n + ' older record' + (n === 1 ? '' : 's');
  return ['Flow stats: ' + a.flows + ' flow' + (a.flows === 1 ? '' : 's') + (a.stopped ? ' (' + a.stopped + ' stopped early, not counted)' : ''),
    'Median work time by type: ' + grp(a.byType), 'By tier: ' + grp(a.byTier), 'By project kind: ' + grp(a.byKind) + ' · by way: ' + grp(a.byWay),
    'Unplanned stops: ' + (u.flows ? u.total + ' in ' + u.flows + ' flow' + (u.flows === 1 ? '' : 's') + (u.unknown ? ' · unknown in ' + older(u.unknown) : '') : 'unknown (' + older(u.unknown) + ' ' + (u.unknown === 1 ? 'has' : 'have') + ' no such field)'),
    'Flows with a FAIL review round: ' + pct(a.failRoundShare) + ' · with no pace record (pace --none) ' + pct(a.paceNoneShare) + ' · pace written by the main agent ' + a.paceByMain,
    'Findings per review hour: ' + (a.findingsPerReviewHour === null ? 'n/a' : a.findingsPerReviewHour) + ' · real ' + a.real + ' of ' + a.judged + ' fail-round findings · escapes ' + a.escapes + ' (later bug flows on the same files ' + a.laterBugFlows + ')',
    ...lensText(a.lensTable),
    ...(a.estimates.flows ? ['Estimate accuracy: actual is ' + a.estimates.medianRatio + 'x the estimate for the whole job (' + a.estimates.flows + ' flow' + (a.estimates.flows === 1 ? '' : 's') + ')' + (a.estimates.tasks ? ', ' + a.estimates.taskMedianRatio + 'x per task (' + a.estimates.tasks + ' task' + (a.estimates.tasks === 1 ? '' : 's') + ')' : '') + ' · flows with no estimate ' + a.estimates.flowsWithout] : ['Estimate accuracy: no flow has an estimate yet']),
    ...(a.redFirst.tasks ? ['Tasks that went red before the first code edit: ' + pct(a.redFirst.first / a.redFirst.tasks) + ' (' + a.redFirst.first + ' of ' + a.redFirst.tasks + ')'] : []),
    ...hookText(a.hookTable),
    'Top finding categories: ' + (a.topCategories.map(([k, n]) => k + ' ' + n).join(' · ') || 'none'),
    'Slowest phase (all flows): ' + (a.slowestPhase ? (L.LABEL[a.slowestPhase[0]] || a.slowestPhase[0]) + ' ' + T.dur(a.slowestPhase[1]) : 'none'),
    stepLine(a.perStep || {}),
    'Test time share of work time: ' + pct(a.testShare),
    'Failed runs by cause: timeout ' + a.causes.timeout + ' · test ' + a.causes.test + ' · setup ' + a.causes.setup + ' · not known ' + a.causes.none,
    'Tokens: ' + (a.tokens.flows ? (a.tokens.input + a.tokens.output) + ' input+output, ' + (a.tokens.cacheRead + a.tokens.cacheWrite) + ' cache, in ' + a.tokens.flows + ' flow' + (a.tokens.flows === 1 ? '' : 's') : 'no flow has usage yet'),
    'Let through past a rule: ' + (Object.entries(a.letThrough).sort((x, y) => y[1] - x[1]).map(([k, n]) => k + ' ' + n).join(' · ') || 'none'),
    'Page marks: ' + (Object.entries(a.pages).map(([p, m]) => p + ' (' + Object.entries(m).map(([k, n]) => k + ' ' + n).join(', ') + ')').join(' · ') || 'none'),
    'Trend (last ' + Math.min(TREND, a.flows) + '): ' + (a.trend ? 'median work ' + T.dur(a.trend.earlierMedianWorkMs) + ' → ' + T.dur(a.trend.laterMedianWorkMs) : 'needs 4 flows')].join('\n');
}
module.exports = { writeRun, runRel, runFiles, runLine, runStale, value, texts, projectOf, valueReport, valueText, MIN_FLOWS, lensRows, lensTable, estimates, verified, ledgerPath, hashOf, tampered, relDir, build, write, writeKept, syncPace, list, aggregate, text, blocks, hookVerdicts, hookTable, median, VERSION };
