'use strict';
// The plan's own rules, written once for the plan page, the page builder's checks and the state report (T7: they moved here from the old
// plan page file):
//   waves(tasks)            which tickets run at the same time (decision 0031)
//   sizeProblems(d, type)   the size gate: over SIZE.min minutes or SIZE.lines lines splits into stacked parts (decision 0037)
const jobEstimate = (d) => (typeof d.estimate === 'number' ? d.estimate : (d.tasks || []).every((t) => typeof t.estimate === 'number') && (d.tasks || []).length ? d.tasks.reduce((n, t) => n + t.estimate, 0) : null);
/** The size gate (docs/decisions/0037): a plan over SIZE.min minutes of agent work or SIZE.lines changed lines splits into `parts`, each a
 *  stacked pull request of at most that size. `lines` is the planner's estimate of changed lines (optional, for the whole job and per part). */
const SIZE = { min: 60, lines: 400 };
const num = (x, hi) => typeof x === 'number' && Number.isFinite(x) && x >= 1 && x <= hi;
/** The problems of a plan's size and parts. A research plan ships no pull request: only its parts' shape is checked. */
function sizeProblems(d, type) {
  const P = [];
  const T = Array.isArray(d.tasks) ? d.tasks.filter((t) => t && t.id) : [];
  const ids = new Set(T.map((t) => t.id));
  if (d.lines !== undefined && !num(d.lines, 99999)) P.push('plan: lines must be a number of changed lines from 1 to 99999 (the whole job)');
  const est = jobEstimate(d);
  const big = (typeof est === 'number' && est > SIZE.min) || (num(d.lines, 99999) && d.lines > SIZE.lines);
  if (d.parts === undefined) {
    if (big && type !== 'research') P.push('too big: split into parts of at most ' + SIZE.min + ' min / ' + SIZE.lines + ' lines (this plan: ' + (typeof est === 'number' ? Math.round(est) + ' min' : 'no estimate') + (num(d.lines, 99999) ? ', ' + d.lines + ' lines' : '') + '). Add "parts": [{title, tasks, estimate, lines}], one stacked pull request each.');
    return P;
  }
  if (!Array.isArray(d.parts) || d.parts.length < 2) return P.concat('parts: a list of 2 parts or more ({title, tasks, estimate, lines}); a plan that fits one pull request leaves parts out');
  const seen = new Map();
  d.parts.forEach((p, i) => {
    const n = 'part ' + (i + 1);
    if (!p || typeof p !== 'object') return P.push(n + ': is not an object');
    if (typeof p.title !== 'string' || !p.title.trim() || p.title.length > 100) P.push(n + ': title is missing (one line, up to 100)');
    if (!num(p.estimate, SIZE.min)) P.push(n + ': estimate must be minutes from 1 to ' + SIZE.min + ' (too big: split it again)');
    if (!num(p.lines, SIZE.lines)) P.push(n + ': lines must be changed lines from 1 to ' + SIZE.lines + ' (too big: split it again)');
    if (!Array.isArray(p.tasks) || !p.tasks.length) return P.push(n + ': tasks is missing: the ids of the tasks this part builds');
    for (const id of p.tasks) {
      if (!ids.has(id)) P.push(n + ': task ' + id + ' is not a task of this plan');
      else if (seen.has(id)) P.push(n + ': task ' + id + ' is in part ' + (seen.get(id) + 1) + ' already');
      else seen.set(id, i);
    }
  });
  for (const t of T) {
    if (!seen.has(t.id)) { P.push(t.id + ': in no part: put every task in one part'); continue; }
    for (const x of Array.isArray(t.needs) ? t.needs : []) if (seen.has(x) && seen.get(x) > seen.get(t.id)) P.push(t.id + ' (part ' + (seen.get(t.id) + 1) + ') needs ' + x + ', which is built later in part ' + (seen.get(x) + 1) + ': a part stacks on the parts before it only');
  }
  return P;
}
/** A task's files as plain paths: "dir/**" and any glob reach everything under the part before the first wildcard. */
const reach = (f) => { const x = String(f).trim().replace(/\\/g, '/').replace(/^\.\//, ''); const g = x.search(/[*?[{]/); return g < 0 ? { p: x, dir: false } : { p: x.slice(0, g).replace(/\/[^/]*$/, '').replace(/\/$/, ''), dir: true }; };
const under = (a, b) => b.dir && (b.p === '' || a.p === b.p || a.p.startsWith(b.p + '/'));
const clash = (a, b) => a.p === b.p || under(a, b) || under(b, a);
/** Waves: tasks that can run at the same time. A task goes in the first wave after every task it `needs` where no task shares a
 *  file with it (a folder entry shares every file under it). Returns { waves: [[id]], of: {id: n}, problems }; problems when a
 *  `needs` names an unknown task or itself, or the needs go round in a circle (then no waves). */
function waves(tasks) {
  const T = (Array.isArray(tasks) ? tasks : []).filter((t) => t && typeof t === 'object' && t.id);
  const byId = new Map(T.map((t) => [t.id, t]));
  const problems = [];
  const needs = (t) => (Array.isArray(t.needs) ? t.needs : []);
  for (const t of T) for (const n of needs(t)) if (n === t.id) problems.push(t.id + ': needs itself');
  else if (!byId.has(n)) problems.push(t.id + ': needs ' + n + ', which is not a task of this plan');
  const order = [];
  const mark = new Map();
  const visit = (t, path) => {
    if (mark.get(t.id) === 2) return true;
    if (mark.get(t.id) === 1) { problems.push('needs go round in a circle: ' + path.concat(t.id).join(' → ') + '. A task cannot wait for itself.'); return false; }
    mark.set(t.id, 1);
    for (const n of needs(t)) if (n !== t.id && byId.has(n) && !visit(byId.get(n), path.concat(t.id))) return false;
    mark.set(t.id, 2);
    order.push(t);
    return true;
  };
  for (const t of T) if (!problems.length) visit(t, []);
  if (problems.length) return { waves: [], of: {}, problems };
  const W = [];
  const of = {};
  for (const t of order) {
    const fs = (Array.isArray(t.files) ? t.files : []).filter((f) => typeof f === 'string' && f.trim()).map(reach);
    let w = needs(t).reduce((m, n) => Math.max(m, of[n] + 1), 0);
    while (W[w] && W[w].some((o) => o.fs.some((a) => fs.some((b) => clash(a, b))))) w++;
    (W[w] = W[w] || []).push({ id: t.id, fs });
    of[t.id] = w;
  }
  return { waves: W.map((x) => x.map((o) => o.id).sort((a, b) => T.indexOf(byId.get(a)) - T.indexOf(byId.get(b)))), of, problems };
}

module.exports = { waves, sizeProblems, SIZE };
