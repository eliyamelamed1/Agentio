'use strict';
// What a flow cost, in tokens: read from the session files Claude Code saves (one .jsonl per session, one per helper agent), which the
// timeline notes as the flow runs (flow-timeline.js, the "file" event). Read for numbers only, never their text: from an assistant
// entry its time, message id, model and usage; from a compaction entry (compactMetadata, isCompactSummary) its time, trigger and sizes.
// Counted between the flow's start and its close, in every session it ran in. Each message is placed by its time: the step it ran in and
// the task (from its task event to the next one, or to the first step into review: the same windows as the timeline's task times).
// Tokens, never money; the four kinds apart. What the files do not hold is unknown: no file noted gives null, never 0; the real effort
// is not in the files ('unknown'); a task with no message has no real model ('unknown', never the planned one).
//   read(dir, now)        the files read once: { msgs, compactions, files } or null; msgs: every counted message { at, step, task,
//                         agent, model, input, output, cacheRead, cacheWrite }, for any other time window (a fix round, a failed check)
//   usage(r, dir, state)  the record's usage block from one read (flow-stats.js build)
//   sum(msgs)             the four kinds added up
const fs = require('fs');
const L = require('./flow-lib'); const T = require('./flow-timeline');
const KINDS = [['input', 'input_tokens'], ['output', 'output_tokens'], ['cacheRead', 'cache_read_input_tokens'], ['cacheWrite', 'cache_creation_input_tokens']];
const UNKNOWN = 'unknown'; const TRIGGER = { manual: 'typed', auto: 'automatic' };
const n = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
const zero = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
const addTo = (a, x) => { for (const [k] of KINDS) a[k] += x[k]; return a; };
const sizeOf = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);
/** The flow's windows from the timeline: its start and close, the step and the task at a time. null: no start. */
function windows(events, now) {
  const t = (e) => Date.parse(e.t); const ev = (events || []).filter((e) => Number.isFinite(t(e)));
  const st = ev.find((e) => e.k === 'start'); if (!st) return null;
  const end = ev.find((e) => e.k === 'end'); const from = t(st); const to = end ? t(end) : Math.max(now || Date.now(), from);
  const phases = ev.filter((e) => e.k === 'phase'); const tasks = ev.filter((e) => e.k === 'task'); const intoReview = phases.find((e) => e.to === 'review');
  const spans = tasks.map((e, i) => { const a = t(e); const b = tasks[i + 1] ? t(tasks[i + 1]) : intoReview && t(intoReview) > a ? t(intoReview) : to; return { id: e.id, a, b: Math.max(a, b) }; });
  return {
    from, to, files: ev.filter((e) => e.k === 'file' && typeof e.path === 'string'),
    step: (at) => { let p = st.phase || null; for (const e of phases) if (t(e) <= at) p = e.to; return p; },
    task: (at) => { let id = null; for (const s of spans) if (at >= s.a && at < s.b) id = s.id; return id; },
  };
}
/** One file's entries that can hold a number (the rest is never parsed), or null when it cannot be read. */
function lines(file) {
  let text; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return null; }
  const out = [];
  for (const l of text.split('\n')) { if (!/"usage"|compactMetadata|isCompactSummary/.test(l)) continue; try { const e = JSON.parse(l); if (e && typeof e === 'object') out.push(e); } catch (x) { /* a broken line */ } }
  return out;
}
/** The counted messages and compactions of the flow, and its files: { msgs, compactions, files } or null (no file noted, or no start). */
function read(dir, now) {
  const w = windows(T.read(dir), now); if (!w || !w.files.length) return null;
  const seen = new Set(); const msgs = []; const compactions = []; let missing = 0;
  const groups = []; // one per session file, one per helper (a helper may be noted under two paths: the first that reads counts)
  for (const f of w.files) {
    const p = L.norm(f.path); const key = f.who === 'helper' ? 'helper:' + (f.id || p) : 'main:' + p;
    let g = groups.find((x) => x.key === key); if (!g) groups.push(g = { key, who: f.who === 'helper' ? 'helper' : 'main', type: f.type || null, paths: [] });
    if (!g.paths.includes(p)) g.paths.push(p); if (!g.type && f.type) g.type = f.type;
  }
  for (const g of groups) {
    const got = g.paths.map(lines).filter(Boolean); if (!got.length) { missing += 1; continue; }
    const agentOf = (e) => (g.who === 'helper' ? g.type || UNKNOWN : e.isSidechain ? UNKNOWN : 'main');
    for (const list of got) {
      let justCounted = false;
      for (const e of list) {
        const at = Date.parse(e.timestamp); const inside = Number.isFinite(at) && at >= w.from && at <= w.to;
        const meta = e.compactMetadata && typeof e.compactMetadata === 'object' ? e.compactMetadata : null;
        if (meta || (e.isCompactSummary && !justCounted)) { // a boundary and the summary after it are one compaction
          const m = meta || {};
          if (inside) compactions.push({ at, step: w.step(at), task: w.task(at), agent: agentOf(e), trigger: TRIGGER[m.trigger] || UNKNOWN, preTokens: sizeOf(m.preTokens), postTokens: sizeOf(m.postTokens) });
          justCounted = true; continue;
        }
        justCounted = false;
        const msg = e.type === 'assistant' && e.message && typeof e.message === 'object' ? e.message : null;
        if (!msg || !msg.usage || typeof msg.usage !== 'object' || !inside || msg.model === '<synthetic>') continue;
        const id = typeof msg.id === 'string' && msg.id ? msg.id : null; if (id) { if (seen.has(id)) continue; seen.add(id); }
        const x = { at: new Date(at).toISOString(), step: w.step(at), task: w.task(at), agent: agentOf(e), model: typeof msg.model === 'string' && msg.model ? msg.model.slice(0, 60) : UNKNOWN };
        for (const [k, src] of KINDS) x[k] = n(msg.usage[src]);
        msgs.push(x);
      }
    }
  }
  if (missing === groups.length) return null; // not one file could be read: the use is unknown
  const count = (who) => groups.filter((g) => g.who === who).length;
  return { msgs, compactions: compactions.sort((a, b) => a.at - b.at).map(({ at, ...c }) => c), files: { sessions: count('main'), helpers: count('helper'), missing } };
}
const sum = (msgs) => msgs.reduce(addTo, zero());
/** The plan's model line of a task ("Opus · high"): { model, effort }, each 'unknown' when the plan does not say. */
function planned(plan, id) {
  const t = [].concat((plan && plan.tasks) || []).find((x) => x && x.id === id); const parts = t && typeof t.model === 'string' ? t.model.split(/\s*·\s*/) : [];
  return { model: (parts[0] || '').trim().slice(0, 40) || UNKNOWN, effort: (parts[1] || '').trim().toLowerCase().slice(0, 20) || UNKNOWN };
}
/** The record's usage block from read()'s result. */
function usage(r, dir, state) {
  const by = (key) => { const o = {}; for (const m of r.msgs) { const k = key(m); if (k !== null && k !== undefined) addTo(o[k] = o[k] || zero(), m); } return o; };
  const rows = []; for (const m of r.msgs) { let row = rows.find((x) => x.step === m.step && x.task === m.task && x.agent === m.agent && x.model === m.model); if (!row) rows.push(row = Object.assign({ step: m.step, task: m.task, agent: m.agent, model: m.model }, zero())); addTo(row, m); }
  const plan = L.readJson(L.flowDir(dir) + '/plan.json', null);
  const tasks = (state.tasks || []).map((t) => {
    const mine = r.msgs.filter((m) => m.task === t.id); const out = {}; for (const m of mine) out[m.model] = (out[m.model] || 0) + m.output;
    const top = Object.entries(out).sort((a, b) => b[1] - a[1])[0]; // the model that wrote most of the task
    return { id: t.id, planned: planned(plan, t.id), real: { model: top && top[1] > 0 ? top[0] : UNKNOWN, effort: UNKNOWN }, tokens: sum(mine) };
  });
  return { files: r.files, total: sum(r.msgs), byStep: by((m) => m.step), byTask: by((m) => m.task), byModel: by((m) => m.model), byAgent: by((m) => m.agent), rows, tasks, compactions: r.compactions };
}
module.exports = { read, usage, sum, planned };
