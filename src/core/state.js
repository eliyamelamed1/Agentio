'use strict';
// The whole state of a task in the new core: one small JSON file, .agentio/state.json in the project. Four phases:
// interview -> plan -> build -> ship. "approved" is the only gate: false until the owner approves the plan (a typed "go", or a card
// moved to Approved), true after; once it is true the agent works alone to the end.
const fs = require('fs'); const path = require('path');
const PHASES = ['interview', 'plan', 'build', 'ship'];

const dirOf = (project) => path.join(project, '.agentio');
const fileOf = (project) => path.join(dirOf(project), 'state.json');

function read(project) {
  try { const s = JSON.parse(fs.readFileSync(fileOf(project), 'utf8')); return s && typeof s === 'object' ? s : null; } catch (e) { return null; }
}
function write(project, state) {
  fs.mkdirSync(dirOf(project), { recursive: true });
  fs.writeFileSync(path.join(dirOf(project), '.gitignore'), '*\n'); // like .flow/: never committed
  fs.writeFileSync(fileOf(project), JSON.stringify(state, null, 2) + '\n');
  return state;
}
/** Opens a task. A card already approved (issue given) starts in build with approved true. */
function start(project, task, opts) {
  const o = opts || {};
  if (!task || typeof task !== 'string') throw new Error('start needs a task line');
  if (o.tier !== undefined && ![0, 1, 2].includes(o.tier)) throw new Error('tier must be 0, 1 or 2');
  const approved = Boolean(o.approved);
  return write(project, { task: task.slice(0, 200), phase: approved ? 'build' : 'interview', approved, tier: o.tier, issue: o.issue, startedAt: new Date().toISOString() });
}
/** Next phase. Leaving the plan needs approval. */
function next(project) {
  const s = read(project); if (!s) throw new Error('no task open');
  const i = PHASES.indexOf(s.phase);
  if (i === PHASES.length - 1) throw new Error('already at ship; run done');
  if (s.phase === 'plan' && !s.approved) throw new Error('the plan is not approved yet: only the owner approves');
  s.phase = PHASES[i + 1]; return write(project, s);
}
/** The owner's approval. Only the plan stage takes it. */
function approve(project) {
  const s = read(project); if (!s) throw new Error('no task open');
  if (s.approved) return s;
  if (s.phase !== 'plan' && s.phase !== 'interview') throw new Error('nothing to approve in ' + s.phase);
  s.approved = true; s.phase = 'build'; s.approvedAt = new Date().toISOString(); return write(project, s);
}
function done(project) {
  const s = read(project); if (!s) return null;
  fs.rmSync(fileOf(project), { force: true }); return Object.assign(s, { phase: 'done' });
}
const line = (s) => (s ? 'Task: ' + s.task + ' · ' + s.phase + (s.approved ? ' · approved: work alone to the end, no stops' : ' · not approved yet') + (s.tier !== undefined ? ' · tier ' + s.tier : '') : null);

module.exports = { PHASES, read, write, start, next, approve, done, line };
