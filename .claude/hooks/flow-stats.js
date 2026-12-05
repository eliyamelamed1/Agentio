'use strict';
// Flow stats: one small analytics record per flow, kept in the PROJECT like its decision record and committed with the work:
// <paths.flowStats, default docs/flow-stats>/<date>-<slug>.json. Written by the engine from the timeline (flow-timeline.js), the
// firings log and the flow state, never typed by the agent: when the flow enters explain, and again when the user closes it.
// No prompt text, no file contents, no task text beyond the file name's slug; reasons and commands are left out.
//   flow-state.js stats   aggregates over every record of the project (the pace agent and the weekly check read it).
const fs = require('fs'); const path = require('path'); const crypto = require('crypto'); const cp = require('child_process');
const L = require('./flow-lib'); const T = require('./flow-timeline'); const DEC = require('./flow-decisions');
const VERSION = 1; const TREND = 10; const TOP = 5;
/** The project's stats folder, relative: paths.flowStats (own, else the home's), else docs/flow-stats; never outside the project. */
function relDir(dir) {
  const v = L.setting(dir, 'paths.flowStats'); const p = v ? v.trim().replace(/\\/g, '/').replace(/\/+$/, '') : 'docs/flow-stats';
  return /^\/|^[A-Za-z]:|(^|\/)\.\.(\/|$)/.test(p) ? 'docs/flow-stats' : p;
}
/** The blocks of this flow by rule id, from the guards' firings log (guards/firings.js), since the flow started. */
function blocks(dir, since) {
  const out = {}; let F; try { F = L.guard('firings'); } catch (e) { return out; }
  let text = ''; try { text = fs.readFileSync(F.filePath(dir), 'utf8'); } catch (e) { return out; }
  for (const l of text.split('\n')) { let e; try { e = JSON.parse(l); } catch (x) { continue; } if (e && e.outcome === 'blocked' && (!since || e.at >= since)) out[e.rule] = (out[e.rule] || 0) + 1; }
  return out;
}
/** The model an agent type runs on: the model: line of its .claude/agents/<type>.md, else "passed at spawn" (the builder). */
function modelOf(root, type) {
  if (!type) return 'unknown';
  const t = (() => { try { return fs.readFileSync(path.join(root, '.claude', 'agents', String(type).replace(/[^\w-]/g, '') + '.md'), 'utf8'); } catch (e) { return ''; } })();
  const m = /^model:\s*(\S+)/m.exec(t); return m ? m[1] : t ? 'passed at spawn' : 'unknown';
}
/** The kit's version: its git sha when the kit is a git checkout here, and a short hash of the installed kit files (state.kitBase). */
function kitVersion(root, state) {
  const g = cp.spawnSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: root, encoding: 'utf8' });
  const own = fs.existsSync(path.join(root, 'evals', 'gate.js')) && g.status === 0 ? g.stdout.trim() : null;
  return { sha: own, files: crypto.createHash('sha1').update(JSON.stringify(state.kitBase || {})).digest('hex').slice(0, 12) };
}
/** The always-loaded and per-turn cost now (guards/context.js), or null when it cannot be measured. */
function cost(root) { try { const m = L.guard('context').measure(root).totals; return { alwaysLoaded: m.total, perTurn: m.hookFlow }; } catch (e) { return null; } }
/** The record of one flow. root: the home or repo (its .claude/), dir: the project. */
function build(dir, root, state, now) {
  const s = T.summarize(T.read(dir), now, T.authors(dir));
  const lens = {}; for (const r of s.reviews) { const x = lens[r.lens] = lens[r.lens] || { rounds: 0, fail: 0, findings: 0 }; x.rounds += 1; if (r.result === 'FAIL') x.fail += 1; x.findings += r.findings || 0; }
  const cats = {}; for (const r of s.reviews) for (const id of r.ids) cats[id] = (cats[id] || 0) + 1;
  const models = {}; for (const a of s.agents) { const k = (a.type || 'unknown') + ' · ' + modelOf(root, a.type); models[k] = (models[k] || 0) + 1; }
  return {
    v: VERSION, date: (state.started || new Date().toISOString()).slice(0, 10), type: state.type, card: state.card ? { id: state.card.id, tier: state.card.tier } : null,
    closed: state.done ? 'done' : state.stopped ? 'stopped' : 'open',
    workMs: s.workMs, waitMs: s.waitMs, totalMs: s.totalMs, stops: s.stops,
    phases: Object.fromEntries(Object.entries(s.phases).map(([p, v]) => [p, { workMs: v.workMs, waitMs: v.waitMs, visits: v.visits, agents: v.agents }])),
    reviews: { rounds: s.rounds, failRounds: s.failRounds, byLens: lens }, findingCategories: cats,
    findings: { total: s.findings, real: s.realFindings, judged: s.judgedFindings, severity: s.severity, perReviewHour: s.findingsPerReviewHour }, escapes: s.escapes,
    files: Array.from(new Set((state.tasks || []).flatMap((t) => (t.files || []).concat(t.tests || [])))).slice(0, 40), // paths only: a later bug flow on them is an escape
    runs: s.runs.map((r) => ({ what: r.what, ms: r.ms, ok: r.ok })), testMs: s.testMs,
    agents: { count: s.agents.length, models }, pace: { none: !!(state.pace && state.pace.none), by: require('./flow-pace').writer(dir) }, retro: s.retro, sealBreaks: s.seals, blocks: blocks(dir, state.started),
    cost: state.statsCost || null, kit: kitVersion(root, state),
  };
}
/** Writes (or rewrites) the flow's record; returns its project-relative path. The file name is chosen once and kept in the state. */
function write(dir, root, state, now) {
  const rel = state.statsFile || relDir(dir) + '/' + (state.started || new Date().toISOString()).slice(0, 10) + '-' + DEC.slug(state.task || 'flow', 50, 'flow');
  let name = rel; if (!state.statsFile) for (let i = 2; fs.existsSync(path.join(dir, name + '.json')); i++) name = rel + '-' + i;
  const file = state.statsFile || name + '.json';
  if (state.statsCost === undefined) state.statsCost = cost(root); // measured once (it runs the hooks), at the first write
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  const text = JSON.stringify(build(dir, root, state, now), null, 1) + '\n';
  fs.writeFileSync(path.join(dir, file), text);
  state.statsFile = file; state.statsHash = hashOf(text); // the hash lives in the out-of-repo state: checked at close
  try { const lg = ledger(dir); lg[path.posix.basename(file)] = state.statsHash; fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(ledgerPath(dir), JSON.stringify(lg)); } catch (e) { /* the record is still checked at close */ }
  return file;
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
/** Conclusions-ready aggregates over the records. */
function aggregate(recs) {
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
    flows: recs.length, byType: by((r) => r.type), byTier: by((r) => r.card && r.card.tier),
    paceNoneShare: recs.length ? recs.filter((r) => r.pace && r.pace.none).length / recs.length : 0, paceByMain: recs.filter((r) => r.pace && r.pace.by === 'main').length,
    failRoundShare: recs.length ? recs.filter((r) => r.reviews && r.reviews.failRounds > 0).length / recs.length : 0,
    topCategories: Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, TOP),
    slowestPhase: Object.entries(phase).sort((a, b) => b[1] - a[1])[0] || null,
    testShare: work ? test / work : 0, trend, last: last.map((r) => ({ file: r.file, type: r.type, workMs: r.workMs })),
  };
}
const pct = (x) => Math.round(x * 100) + '%';
/** The aggregates as short lines. */
function text(a) {
  if (!a.flows) return 'No flow stats yet (docs/flow-stats/ is empty).';
  const grp = (g) => Object.entries(g).map(([k, v]) => k + ' ' + T.dur(v.medianWorkMs) + ' (' + v.n + ')').join(' · ') || 'none';
  return ['Flow stats: ' + a.flows + ' flow' + (a.flows === 1 ? '' : 's'),
    'Median work time by type: ' + grp(a.byType), 'By tier: ' + grp(a.byTier),
    'Flows with a FAIL review round: ' + pct(a.failRoundShare) + ' · with no pace record (pace --none) ' + pct(a.paceNoneShare) + ' · pace written by the main agent ' + a.paceByMain,
    'Findings per review hour: ' + (a.findingsPerReviewHour === null ? 'n/a' : a.findingsPerReviewHour) + ' · real ' + a.real + ' of ' + a.judged + ' fail-round findings · escapes ' + a.escapes + ' (later bug flows on the same files ' + a.laterBugFlows + ')',
    'Top finding categories: ' + (a.topCategories.map(([k, n]) => k + ' ' + n).join(' · ') || 'none'),
    'Slowest phase (all flows): ' + (a.slowestPhase ? (L.LABEL[a.slowestPhase[0]] || a.slowestPhase[0]) + ' ' + T.dur(a.slowestPhase[1]) : 'none'),
    'Test time share of work time: ' + pct(a.testShare),
    'Trend (last ' + Math.min(TREND, a.flows) + '): ' + (a.trend ? 'median work ' + T.dur(a.trend.earlierMedianWorkMs) + ' → ' + T.dur(a.trend.laterMedianWorkMs) : 'needs 4 flows')].join('\n');
}
module.exports = { verified, ledgerPath, hashOf, tampered, relDir, build, write, list, aggregate, text, blocks, median, VERSION };
