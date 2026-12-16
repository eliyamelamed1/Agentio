'use strict';
// The checked copy of a flow's record (flow-stats.js): the one thing a report may post. copy(rec, { mode, records, names }) returns
// { copy, dropped }; the final page's panel and the sender both call it, so what is shown is what is sent.
//  - An allowlist (FIELDS): times, stops, unplanned stops, blocks per check and the retro's verdicts, things let through past a rule,
//    broken seals, review counts, later bugs, the project's kind, languages and size (small, medium, large), the kit and the tier,
//    the tokens by kind per step, task, model and agent, each task's planned and real model, the compactions (usage), what each step
//    caught by severity against its tokens and time, caught before code against after, the rework share (value: counts only), per
//    page the user read its mark, size, wait and changes asked, the interview's rounds and unclear notes counted (comfort), and the
//    setup: system, Claude Code version, the checks the project has (setup; a missing one is "unknown", never guessed).
//    A field added to the record later is not copied until it is listed here. A number field that holds anything else reads null.
//  - Names the kit does not own (a custom agent, a project's own rule, a category or lens it does not ship) become "other".
//  - File names never leave: later bug flows on the record's files are counted from the other records first (laterBugs).
//  - mode "texts": each text line (task, plan, agreed, decision, advice, lessons, pace, the page marks' words, the unclear notes)
//    passes scrub() and is capped at LINE_MAX; a refused line is left out and named in `dropped` ({ field, line, why, text }: for the
//    panel, never sent). mode "numbers" (the user's "flow report numbers"): no texts at all; the marks still go, as numbers do.
const L = require('./flow-lib'); const LO = require('./flow-loose'); const T = require('./flow-timeline');
const SECRET = L.guard('secrets').SECRET; // the one secret shape list (guards/secrets.js); placeholders are refused here too
const LINE_MAX = 220; const LINES_MAX = 20; const RUNS_MAX = 200; const TASKS_MAX = 50; const OTHER = 'other';
const MODES = ['texts', 'numbers'];
const TEXTS = ['task', 'plan', 'agreed', 'decision', 'advice', 'lessons', 'pace', 'marks', 'unclear'];
const FIELDS = ['v', 'date', 'type', 'card', 'closed', 'way', 'project', 'workMs', 'waitMs', 'totalMs', 'stops', 'unplanned', 'phases', 'reviews',
  'findingCategories', 'findings', 'escapes', 'laterBugs', 'estimate', 'runs', 'testMs', 'agents', 'pace', 'retro', 'sealBreaks', 'blocks', 'hooks',
  'letThrough', 'cost', 'kit', 'usage', 'value', 'comfort', 'setup', 'notes', 'texts'];
// The names the kit owns. Anything else is sent as "other".
const PHASES = Object.keys(L.LABEL); const TYPES = Object.keys(L.TYPES); const LET = LO.KINDS.map((k) => k[0]);
const RUN_WHY = ['timeout', 'test', 'setup']; // flow-timeline.js cause(): why a gate run failed
const CAUSES = ['questions page', 'plan page', 'changed plan', 'result page', 'agent asked', 'hook asked', 'turn ended']; // flow-timeline.js causeOf
const KINDS = ['game', 'web app', 'mobile app', 'tool', 'library', 'other']; // flow-stats.js projectOf
const LANGS = ['JavaScript', 'TypeScript', 'Python', 'Ruby', 'Go', 'Rust', 'Java', 'Kotlin', 'Swift', 'C', 'C++', 'C#', 'PHP', 'Dart', 'Lua', 'GDScript', 'Scala', 'Elixir', 'Shell', 'PowerShell', 'Vue', 'Svelte', 'HTML', 'CSS', 'SQL'];
const RULES = ['agent-model', 'config-rules', 'env-files', 'flow-compact', 'flow-first', 'flow-guard', 'flow-proof', 'flow-turn', 'force-push', 'independence', 'no-bypass', 'no-poll', 'no-skip-tests', 'prepush', 'push-main', 'rm-root', 'secrets', 'weekly-check']; // guards/rules/
const AGENTS = ['builder', 'codebase-owner', 'definition-checker', 'research-auditor', 'researcher', 'user-advocate', 'general-purpose', 'Explore', 'Plan', 'statusline-setup', 'unknown'];
const MODEL = /^(?:(?:claude-)?(?:opus|sonnet|haiku)[\w.-]{0,30}|inherit|passed at spawn|unknown)$/;
const LENSES = ['code', 'security', 'second', 'page'];
const CATEGORIES = ['code-conventions', 'code-dup', 'code-edge', 'code-errors', 'code-extra-files', 'code-plan-match', 'code-stale-docs', 'code-weak-test',
  'sec-authz', 'sec-deps', 'sec-exposure', 'sec-file-shell', 'sec-injection', 'sec-input', 'sec-secrets', 'plan-blast', 'plan-checkable', 'plan-clarity',
  'plan-coverage', 'plan-fact', 'plan-files', 'plan-missing-task', 'plan-risk', 'plan-scope', 'plan-test-proves', 'res-recompute', 'res-source',
  'res-unsupported', 'second-acceptance', 'second-prod', 'page-widths', 'ux-click', 'ux-copy', 'ux-degenerate', 'ux-design', 'ux-phone', 'kit-budget',
  'kit-direction', 'kit-facts'].concat(RULES); // the review checklists' ids (workflow/skills/flow/review.md, the factory lenses)
const RUNS = ['red', 'verify', 'proof', 'simplify']; const CHECKS = ['test', 'typecheck', 'lint', 'e2e'];
const TIERS = ['low', 'medium', 'high', 'lookup', 'mechanical', 'verify', 'research', 'build', 'review', 'recheck', 'coordinate', 'design', 'debug', 'security', 'critical'];
const SEVS = ['critical', 'high', 'medium', 'low']; const VERDICTS = ['helped', 'friction', 'deadEnd'];
const LENS_NUMS = ['rounds', 'fail', 'findings', 'real', 'judged', 'reviewMs', 'round1', 'later', 'afterPass', 'critAfterPass'];

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
const num = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);
/** A known name as it is, an unknown one as "other"; missing stays null (unknown). */
const pick = (x, list) => (x === undefined || x === null ? null : list.includes(x) ? x : OTHER);
const nums = (o, keys) => Object.fromEntries(keys.map((k) => [k, num(o && o[k])]));
const sevs = (o) => Object.fromEntries(SEVS.map((k) => [k, num(o && o[k]) || 0]));
/** A map keyed by names: known keys kept, the rest summed under "other". each(v) gives the copied value; add(a, b) sums two. */
function byName(o, list, each, add) {
  if (!obj(o)) return null; const out = {};
  for (const [k, v] of Object.entries(o)) { const key = pick(k, list); const c = each(v); out[key] = key in out ? add(out[key], c) : c; }
  return out;
}
const count = (v) => num(v) || 0; const plus = (a, b) => a + b;
const addAll = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, obj(a[k]) ? addAll(a[k], b[k]) : (a[k] || 0) + (b[k] || 0)]));
const lensOf = (v) => Object.assign(Object.fromEntries(LENS_NUMS.map((k) => [k, count(obj(v) && v[k])])), { sev: sevs(obj(v) && v.sev) });
const phaseOf = (v) => Object.fromEntries(['workMs', 'waitMs', 'visits', 'agents'].map((k) => [k, count(obj(v) && v[k])]));
const verdictOf = (v) => Object.fromEntries(VERDICTS.map((k) => [k, count(obj(v) && v[k])]));
/** The project's size by its file count: small under 200, medium under 2000, large from 2000. */
const size = (n) => (num(n) === null ? null : n < 200 ? 'small' : n < 2000 ? 'medium' : 'large');
const agentKey = (k) => { const i = k.lastIndexOf(' · '); const type = i < 0 ? k : k.slice(0, i); const model = i < 0 ? '' : k.slice(i + 3); return pick(type, AGENTS) + ' · ' + (MODEL.test(model) ? model : OTHER); };
// usage (flow-usage.js): numbers by kind; step, task, agent and model names checked like the rest.
const KIND_KEYS = ['input', 'output', 'cacheRead', 'cacheWrite']; const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max', 'unknown'];
const TRIGGERS = ['typed', 'automatic', 'unknown']; const ROWS_MAX = 200; const COMPACT_MAX = 50;
const kindsOf = (v) => nums(obj(v), KIND_KEYS);
const modelName = (x) => (x === undefined || x === null ? null : MODEL.test(String(x).toLowerCase()) ? String(x) : OTHER);
const taskId = (x) => (x === undefined || x === null ? null : /^T\d{1,3}$/.test(x) ? x : OTHER);
const agentName = (x) => pick(x, ['main'].concat(AGENTS));
function byKey(o, key) { if (!obj(o)) return null; const out = {}; for (const [k, v] of Object.entries(o)) { const c = kindsOf(v); const n = key(k); out[n] = n in out ? addAll(out[n], c) : c; } return out; }
const modelEffort = (v) => ({ model: modelName(obj(v) && v.model), effort: pick(obj(v) && v.effort, EFFORTS) });
function usageOf(u) {
  if (!obj(u)) return null; const arr = (x, max) => (Array.isArray(x) ? x.slice(0, max).map((y) => obj(y) || {}) : []);
  return { files: nums(obj(u.files), ['sessions', 'helpers', 'missing']), total: kindsOf(u.total),
    byStep: byKey(u.byStep, (k) => pick(k, PHASES)), byTask: byKey(u.byTask, taskId), byModel: byKey(u.byModel, modelName), byAgent: byKey(u.byAgent, agentName),
    rows: arr(u.rows, ROWS_MAX).map((r) => Object.assign({ step: pick(r.step, PHASES), task: taskId(r.task), agent: agentName(r.agent), model: modelName(r.model) }, kindsOf(r))),
    tasks: arr(u.tasks, TASKS_MAX).map((t) => ({ id: taskId(t.id), planned: modelEffort(t.planned), real: modelEffort(t.real), tokens: kindsOf(t.tokens) })),
    compactions: arr(u.compactions, COMPACT_MAX).map((c) => ({ step: pick(c.step, PHASES), task: taskId(c.task), agent: agentName(c.agent), trigger: pick(c.trigger, TRIGGERS), preTokens: num(c.preTokens), postTokens: num(c.postTokens) })) };
}
// value (flow-stats.js valueOf): counts by severity, tokens, times and shares; step names checked like the rest. 'unknown' stays
// 'unknown' (a count with no source), never 0; anything else that is not a number reads null.
const UNK = 'unknown'; const STEPS = ['questions', 'plan', 'tests', 'build', 'verify', 'mutate', 'review'];
const STEP_NUMS = ['rounds', 'redFirst', 'of', 'runs', 'killed', 'survived', 'ms', 'workMs'];
const known = (x, f) => (x === UNK ? UNK : obj(x) ? f(x) : null);
const numOr = (x) => (x === UNK ? UNK : num(x));
const caughtOf = (c) => Object.assign(nums(c, ['critical', 'medium', 'minor', 'unknown']), Array.isArray(c.missing) ? { missing: c.missing.slice(0, STEPS.length).map((s) => pick(s, STEPS)) } : {});
function stepOf(s) {
  if (s === UNK) return UNK; if (!obj(s)) return null; const out = {};
  if ('caught' in s) out.caught = known(s.caught, caughtOf);
  for (const k of STEP_NUMS) if (k in s) out[k] = numOr(s[k]);
  if ('tokens' in s) out.tokens = known(s.tokens, kindsOf);
  return out;
}
function valueOf(v) {
  if (!obj(v)) return null; const c = obj(v.caught); const co = obj(v.cost);
  return { caught: c ? { before: known(c.before, caughtOf), after: known(c.after, caughtOf) } : null,
    agreed: known(v.agreed, (a) => nums(a, ['proven', 'of'])), change: known(v.change, (a) => nums(a, ['files', 'added', 'removed', 'newTests'])),
    cost: co ? { tokens: known(co.tokens, kindsOf), workMs: num(co.workMs), waitMs: num(co.waitMs) } : null,
    steps: byName(v.steps, STEPS, stepOf, (a) => a),
    rework: known(v.rework, (r) => ({ ms: num(r.ms), share: numOr(r.share), tokens: known(r.tokens, kindsOf), tokenShare: numOr(r.tokenShare) })) };
}
// comfort (flow-stats.js comfortOf): per page the mark, its size, the wait at its stop, the changes asked; setup: what the machine told.
const PAGES = T.PAGES; const PAGE_MARKS = T.MARKS; const UNMARKED = T.UNMARKED;
const SYSTEMS = ['windows', 'mac', 'linux']; const CC_VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,4}(?:-[\w.]{1,20})?$/;
const markName = (x) => (x === undefined || x === null ? UNMARKED : PAGE_MARKS.concat(UNMARKED).includes(x) ? x : OTHER);
function comfortOf(c) {
  if (c === UNK) return UNK; if (!obj(c)) return null; const ps = obj(c.pages) || {};
  return { pages: Object.fromEntries(PAGES.map((p) => { const v = obj(ps[p]) || {}; return [p, { mark: markName(v.mark), size: obj(v.size) ? nums(v.size, ['items', 'words']) : null, waitMs: num(v.waitMs), changes: num(v.changes) }]; })),
    rounds: num(c.rounds), unclear: num(c.unclear) };
}
const setupOf = (s) => ({ system: SYSTEMS.includes(s.system) ? s.system : UNK, claude: typeof s.claude === 'string' && CC_VERSION.test(s.claude) ? s.claude : UNK,
  checks: Array.isArray(s.checks) ? s.checks.slice(0, CHECKS.length).map((x) => pick(x, CHECKS)) : UNK });
const runWhat = (w) => { const [kind, key] = String(w || '').split(' '); return pick(kind, RUNS) + (key === undefined ? '' : ' ' + pick(key, CHECKS)); };
/** Bug flows after this record that touched one of its files: counted here, so the file names never have to leave. null: no list. */
function laterBugs(rec, records) {
  if (!Array.isArray(records)) return null;
  const i = records.findIndex((r) => r === rec || (rec.file && r && r.file === rec.file));
  const later = i >= 0 ? records.slice(i + 1) : records.filter((r) => r && String(r.date) > String(rec.date));
  const mine = new Set([].concat(rec.files || []));
  return later.filter((b) => b && b.type === 'bug' && [].concat(b.files || []).some((f) => mine.has(f))).length;
}

// The scrub. Pairs like and/or are words, not paths; a line with any other slash-joined word is refused.
const SLASH_WORDS = new Set(['and', 'or', 'on', 'off', 'yes', 'no', 'in', 'out', 'i', 'o', 'w', 'n', 'a', 'he', 'she', 'him', 'her', 'his', 'read', 'write', 'true', 'false', 'pass', 'fail', 'before', 'after', 'up', 'down', 'plus', 'minus', 'left', 'right']);
const EXT = 'js|mjs|cjs|jsx|ts|tsx|json|md|html?|css|scss|py|rb|go|rs|java|kt|swift|c|h|cpp|cc|hpp|cs|php|ya?ml|toml|txt|sh|ps1|bat|cmd|env|lock|xml|sql|svg|png|jpe?g|gif|ini|cfg|conf|log|csv|gd|lua|dart|vue|svelte|exe|dll|zip|pdf';
const RISKS = [
  ['a secret', (l) => SECRET.test(l) || /\b(?:pass(?:word)?|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*\S/i.test(l) || /(?<![\w+=-])(?=[\w+=-]*\d)(?=[\w+=-]*[A-Za-z])[\w+=-]{32,}/.test(l)],
  ['an email', (l) => /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(l)],
  ['a mention', (l) => /(?:^|[^\w.+-])@[A-Za-z\d][\w-]*/.test(l)], // a GitHub @name would notify that user once posted
  ['a link', (l) => /\b[a-z][\w+.-]*:\/\/|\bwww\./i.test(l)],
  ['a path', (l) => /\b[A-Za-z]:[\\/]|[\w.~-]\\[\w.-]|(?:^|[^\w.])(?:~|\.{1,2})[\\/]|(?:^|[\s"'`(\[=:])\/[\w.-]/.test(l)
    || (l.match(/[\w.-]+(?:\/[\w.-]+)+/g) || []).some((m) => { const p = m.split('/'); return !(p.every((x) => /^\d+$/.test(x)) || p.every((x) => SLASH_WORDS.has(x.toLowerCase()))); })],
  ['a file name', (l) => new RegExp('\\b[\\w-]+\\.(?:' + EXT + ')\\b', 'i').test(l) || /(?:^|[\s"'`(\[])\.[A-Za-z][\w-]*/.test(l) || /\b[\w-]{2,}\.[A-Za-z][A-Za-z0-9]{0,4}\b/.test(l)],
];
/** Why a text line may not be sent ('a secret', 'an email', 'a mention', 'a link', 'a path', 'a file name', "the project's name"), or null. names: the
 *  project's own names (its folder, its package name); one matches in any case, with or without its separators. */
function scrub(line, names) {
  const l = String(line == null ? '' : line);
  for (const [why, risky] of RISKS) if (risky(l)) return why;
  for (const n of [].concat(names || [])) {
    const parts = String(n || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); if (parts.join('').length < 3) continue;
    if (new RegExp('(?:^|[^a-z0-9])' + parts.join('[\\s_.-]*') + '(?:$|[^a-z0-9])', 'i').test(l)) return "the project's name";
  }
  return null;
}
/** The texts that pass the scrub, each capped at LINE_MAX; each refused line goes to `dropped`. The whole line is scrubbed before the
 *  cap, so a cut never hides half a secret. */
/** "@name" written "@ name": GitHub links (and notifies) no one, and the line is kept. An email keeps its @ (and is still dropped). */
const unmention = (l) => l.replace(/(^|[^\w.+-])@(?=[A-Za-z\d])/g, '$1@ ');
function textsOf(t, names, dropped) {
  const out = {};
  for (const f of TEXTS) {
    const one = f === 'task'; const kept = [];
    (one ? [t[f]] : [].concat(t[f] || []).slice(0, LINES_MAX)).forEach((x, i) => {
      const s = unmention(String(x == null ? '' : x).replace(/\s+/g, ' ').trim()); if (!s) return;
      const why = scrub(s, names); if (why) dropped.push({ field: f, line: i + 1, why, text: s.slice(0, LINE_MAX) }); else kept.push(s.slice(0, LINE_MAX));
    });
    out[f] = one ? (kept[0] || null) : kept;
  }
  return out;
}
/** The checked copy of one record. opts.mode: "texts" or "numbers" (no texts); opts.records: every record of the project, oldest first
 *  (for laterBugs; none: null); opts.names: the project's own names, refused in a text. Returns { copy, dropped }. */
function copy(rec, opts) {
  const o = opts || {}; if (!MODES.includes(o.mode)) throw new Error('flow-report: unknown mode "' + o.mode + '" (one of: ' + MODES.join(', ') + ')');
  const r = obj(rec) || {}; const p = obj(r.project); const rv = obj(r.reviews); const fi = obj(r.findings); const es = obj(r.estimate); const ag = obj(r.agents);
  const dropped = [];
  const c = {
    v: num(r.v), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null, type: pick(r.type, TYPES), card: obj(r.card) ? { tier: pick(r.card.tier, TIERS) } : null,
    closed: pick(r.closed, ['done', 'stopped', 'open']), way: pick(r.way, ['loose', 'strict']),
    project: p ? { kind: pick(p.kind, KINDS), languages: [].concat(p.languages || []).slice(0, 3).map((x) => pick(x, LANGS)), size: size(p.files) } : null,
    workMs: num(r.workMs), waitMs: num(r.waitMs), totalMs: num(r.totalMs), stops: num(r.stops),
    unplanned: Array.isArray(r.unplanned) ? r.unplanned.map((u) => ({ step: pick(obj(u) && u.step, PHASES), cause: pick(obj(u) && u.cause, CAUSES), ms: num(obj(u) && u.ms) })) : null,
    phases: byName(r.phases, PHASES, phaseOf, addAll),
    reviews: rv ? { rounds: num(rv.rounds), failRounds: num(rv.failRounds), byLens: byName(rv.byLens, LENSES, lensOf, addAll) } : null,
    findingCategories: byName(r.findingCategories, CATEGORIES, count, plus),
    findings: fi ? Object.assign(nums(fi, ['total', 'real', 'judged']), { severity: sevs(obj(fi.severity)), perReviewHour: num(fi.perReviewHour) }) : null,
    escapes: obj(r.escapes) ? nums(r.escapes, ['lensFailAfterPass', 'reopened', 'total']) : null, laterBugs: laterBugs(r, o.records),
    estimate: es ? Object.assign(nums(es, ['totalMin', 'actualMin', 'missing']), { tasks: [].concat(es.tasks || []).slice(0, TASKS_MAX).map((t) => ({ id: /^T\d{1,3}$/.test(obj(t) && t.id) ? t.id : OTHER, estimateMin: num(obj(t) && t.estimateMin), actualMin: num(obj(t) && t.actualMin), redFirst: obj(t) && typeof t.redFirst === 'boolean' ? t.redFirst : null })) }) : null,
    runs: Array.isArray(r.runs) ? r.runs.slice(0, RUNS_MAX).map((x) => ({ what: runWhat(obj(x) && x.what), ms: num(obj(x) && x.ms), ok: !!(obj(x) && x.ok), why: pick(obj(x) && x.why, RUN_WHY) })) : null, testMs: num(r.testMs),
    agents: ag ? { count: num(ag.count), models: obj(ag.models) ? Object.entries(ag.models).reduce((m, [k, v]) => { const key = agentKey(k); m[key] = (m[key] || 0) + count(v); return m; }, {}) : null } : null,
    pace: obj(r.pace) ? { none: !!r.pace.none, by: pick(r.pace.by, ['main', 'sub-agent']) } : null, retro: obj(r.retro) ? nums(r.retro, ['kept', 'rolledBack']) : null,
    sealBreaks: num(r.sealBreaks), blocks: byName(r.blocks, RULES, count, plus), hooks: byName(r.hooks, RULES, verdictOf, addAll),
    letThrough: Array.isArray(r.loosened) ? r.loosened.reduce((m, x) => { const k = pick(obj(x) && x.kind, LET) || OTHER; m[k] = (m[k] || 0) + 1; return m; }, {}) : null,
    cost: obj(r.cost) ? nums(r.cost, ['alwaysLoaded', 'perTurn']) : null,
    kit: obj(r.kit) ? Object.fromEntries(['sha', 'files'].map((k) => [k, /^[0-9a-f]{6,40}$/.test(r.kit[k]) ? r.kit[k] : null])) : null,
    usage: usageOf(r.usage), value: valueOf(r.value), comfort: comfortOf(r.comfort), setup: setupOf(obj(r.setup) || {}),
    notes: obj(r.notes) ? { of: num(r.notes.of), written: count(r.notes.written), missing: Array.isArray(r.notes.missing) ? r.notes.missing.length : count(r.notes.missing) } : null, // task ids are never sent
  };
  if (o.mode === 'texts' && obj(r.texts)) c.texts = textsOf(r.texts, o.names, dropped);
  return { copy: c, dropped };
}
module.exports = { copy, scrub, FIELDS, TEXTS, obj, MODES, LINE_MAX };
// Sending (flow-report-send.js) and the final page's panel (flow-report-panel.js) live beside this file; their names are still read
// here, on first use, so either file may load first (each requires this one).
for (const [file, names] of [['./flow-report-send', ['body', 'TYPED', 'PAGE', 'markOf', 'typed', 'onClose', 'start', 'unfinished', 'status', 'retry']], ['./flow-report-panel', ['panel']]])
  for (const n of names) Object.defineProperty(module.exports, n, { enumerable: true, get: () => require(file)[n] });
