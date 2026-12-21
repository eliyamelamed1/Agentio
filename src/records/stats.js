'use strict';
// Aggregates over the flow-stats records of finished runs (docs/flow-stats/*.json). Read-only: kept for the proposals script after the
// old engine was removed (docs/rebuild-2026-12-21/DECISIONS.md). Offline, no dependencies, Node 18+.
const fs = require('fs'); const path = require('path');
const TREND = 10; const TOP = 5; const relDir = () => 'docs/flow-stats'; const VERDICTS = ['helped', 'friction', 'deadEnd'];
/** Hook value over some flows, per rule: blocks, and the retro verdicts where a flow judged them. */
function hookTable(recs) {
  const t = {};
  for (const r of recs) {
    for (const [rule, n] of Object.entries(r.blocks || {})) { const o = t[rule] = t[rule] || { blocks: 0, flows: 0, judged: 0, helped: 0, friction: 0, deadEnd: 0 }; o.blocks += n; o.flows++; }
    for (const [rule, v] of Object.entries(r.hooks || {})) { const o = t[rule] = t[rule] || { blocks: 0, flows: 0, judged: 0, helped: 0, friction: 0, deadEnd: 0 }; o.judged++; for (const k of VERDICTS) o[k] += v[k] || 0; }
  }
  return t;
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
module.exports = { list, aggregate, hookTable, lensRows, lensTable, estimates, median, MIN_FLOWS };
