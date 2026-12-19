'use strict';
// The parts of a split plan (docs/decisions/0037). When the user approves a plan with `parts`, the parts are kept in the state and one
// issue per part goes on the board: title "<task> · part N of M", body the part's spec and tasks, labels "Approved (task)" and
// "feature: <slug>", the one feature tag every part shares (the board's Action places them). The GitHub tool runs with its own
// sign-in. When it is missing or fails: one line "parts not filed: <why>", never a stop. STATE ship --part N reads the kept parts
// (flow-ship.js): part 1 opens its pull request on the branch work lands on (flow-ship.js targetOf: develop, else main), part N on part
// N-1's branch.
const L = require('./flow-lib');
const GH_SEC = 30; const APPROVED = 'Approved (task)';
// Characters a Windows shell would read are left out of anything passed as an argument (gh.cmd runs through it); the body goes on stdin.
const safe = (s, n) => String(s || '').replace(/["%!^&|<>`$\\\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'task';

/** The approved plan's parts: [{ n, title, tasks, estimate, lines }], or null when it has none. */
function keep(dir) {
  const plan = L.readJson(L.flowDir(dir) + '/plan.json', null);
  const parts = plan && Array.isArray(plan.parts) && plan.parts.length > 1 ? plan.parts : null;
  return parts ? parts.map((p, i) => ({ n: i + 1, title: String((p && p.title) || ''), tasks: [].concat((p && p.tasks) || []), estimate: p && p.estimate, lines: p && p.lines })) : null;
}

/** A part's issue body: what the part builds, its tasks, its size and what it stacks on. */
function body(plan, part, m) {
  const byId = new Map([].concat(plan.tasks || []).filter((t) => t && t.id).map((t) => [t.id, t]));
  const spec = (plan.spec && plan.spec.title) || plan.title || '';
  return ['Part ' + part.n + ' of ' + m + (spec ? ' of: ' + spec : '') + '. ' + (part.n === 1 ? 'Base: the branch work lands on (develop, else main).' : 'Stacks on part ' + (part.n - 1) + '.'), '',
    '**' + part.title + '** (~' + part.estimate + ' min, ~' + part.lines + ' changed lines)', '',
    ...part.tasks.map((id) => { const t = byId.get(id) || {}; return '- ' + id + (t.title ? ': ' + t.title : '') + (t.does ? ' (' + t.does + ')' : ''); })].join('\n') + '\n';
}

/** After the plan approval: one issue per kept part. Returns the line for the agent, or null when the plan has no parts. */
function file(dir, state) {
  const parts = state.parts; if (!Array.isArray(parts) || !parts.length) return null;
  const plan = L.readJson(L.flowDir(dir) + '/plan.json', {}) || {};
  const feature = 'feature: ' + slug(state.task); state.feature = feature;
  const { gh } = require('./flow-report-send'); const until = Date.now() + GH_SEC * 1000;
  const G = (args, input) => gh(args, input || '', until, { cwd: dir, limit: GH_SEC });
  // The labels may exist already: that answer is fine, the issue calls below say what really failed.
  G(['label', 'create', feature, '--color', 'c5def5', '--description', 'Parts of one task']); G(['label', 'create', APPROVED, '--color', '0e8a16']);
  const made = [];
  for (const p of parts) {
    const r = G(['issue', 'create', '--title', safe(state.task, 100) + ' · part ' + p.n + ' of ' + parts.length, '--body-file', '-', '--label', APPROVED, '--label', feature], body(plan, p, parts.length));
    if (!r.ok) return 'parts not filed: ' + r.why + (made.length ? ' (filed before it: ' + made.join(', ') + ')' : '') + '. File them by hand, or go on without them.';
    const n = (/\/issues\/(\d+)/.exec(r.out) || [])[1]; p.issue = n ? Number(n) : null; made.push(n ? '#' + n : 'part ' + p.n);
  }
  return 'Parts filed on the board: ' + made.join(', ') + ' (label "' + feature + '"). Build part 1 on a branch from the branch work lands on (develop, else main), each next part on a branch from the one before; after the final approval ship them in order: STATE ship --part N on each branch.';
}
module.exports = { keep, file, slug };
