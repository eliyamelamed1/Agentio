'use strict';
// The plan approval: the one set of steps behind both ways a plan is approved. The user's /flow ok (flow-turn.js) and, in Auto mode
// (flow-mode.js, the user's own receipted pick), the agent's STATE auto-ok after a fresh critic signed this exact plan (flow-state.js).
// Checks: the page was built from this plan; the critic's record is of this plan, by an agent that did not write it (team/INDEPENDENCE.md).
// Steps: a changed plan applied (flow-replan.js), the approval and its hash, the plan sealed, the receipt, the factory card, the parts.
const fs = require('fs');
const L = require('./flow-lib');
const S = require('./flow-seal');
const RP = require('./flow-replan');
const IND = L.guard('independence');
// What each way says. by 'user': word for word what /flow ok always said.
const SAID = {
  user: {
    noPage: 'The user said ok, but there is no plan page yet, so nothing was approved. Build .flow/plan.html and show it.',
    stale: 'The user said ok, but plan.json or tasks.json changed after the page was built, so the user did not see this plan. Nothing was approved. Rebuild the page (PAGE plan) and ask again.',
    what: (re) => (re ? 'the changed plan' : 'the plan'),
    done: (cli) => 'The user approved the plan. .flow/plan.json and tasks.json are now frozen. Run: ' + cli + ' next',
    changed: (text) => text,
  },
  auto: {
    noPage: 'Nothing was approved: there is no plan page yet. Build .flow/plan.html (PAGE plan), then run STATE auto-ok again.',
    stale: 'Nothing was approved: plan.json or tasks.json changed after the page was built, so the page does not show this plan. Rebuild the page (PAGE plan), have a fresh critic sign this plan, then run STATE auto-ok again.',
    what: (re) => (re ? 'the changed plan' : 'the plan') + ', by auto mode (the user\'s pick)',
    done: (cli) => 'Auto mode approved the plan (the user\'s pick; a fresh critic signed this plan). .flow/plan.json and tasks.json are now frozen. Run: ' + cli + ' next',
    changed: (text) => text.replace(/^The user approved/, 'Auto mode approved'),
  },
};
/** The plan stop waits: the plan phase, or a changed plan mid-flow that is ready (flow-replan.js), with the plan not yet approved. */
const waits = (state) => (state.phase === 'plan' || RP.ready(state)) && !state.approvals.plan;
/** Approves the plan that waits. by: 'user' (/flow ok) or 'auto' (STATE auto-ok). ctx: { receipt(what), kept(state, kind), cli }:
 *  receipt records the approval and keeps its line for the caller to say first.
 *  Returns { ok, lines }: the lines to say, the refusal's reason when ok is false. The caller writes the state. */
function plan(dir, state, by, ctx) {
  const say = SAID[by]; const no = (line) => ({ ok: false, lines: [line] });
  if (!fs.existsSync(L.flowDir(dir) + '/plan.html')) return no(say.noPage);
  const built = (/<meta name="flow-plan" content="([0-9a-f]+)">/.exec(fs.readFileSync(L.flowDir(dir) + '/plan.html', 'utf8')) || [])[1];
  if (built !== L.planHash(dir)) return no(say.stale);
  // Not for a changed plan the loose way showed with no checker rounds (flow-replan.js unsigned): the user's ok is the check.
  // Auto mode has no such ok, so its plan is always signed, the loose way too.
  const ind = by === 'user' && RP.unsigned(state) ? { ok: true, mode: null } : IND.check(dir, state, 'critic');
  if (!ind.ok) return no('Nothing was approved: ' + ind.why);
  const re = state.replan ? RP.apply(dir, state) : null; if (re && re.error) return no('Nothing was approved: ' + re.error);
  state.approvals.plan = true; state.approvedPlan = L.planHash(dir); S.sealPlan(dir, state);
  ctx.receipt(say.what(re)); ctx.kept(state, 'plan'); const lines = []; // the receipt's line: the caller says it first
  state.userPlan = require('./flow-supervisor').planOf(re ? state.tasks : RP.read(dir, state).tasks); // the last plan approved
  if (re) return { ok: true, lines: lines.concat(say.changed(re.text) + ' Go on with the work.', ind.mode ? IND.modeLine(ind.mode) : 'No checker signed it (the loose way): a checker\'s notes go to the builders\' briefs and the result page, never into this plan.') };
  if (state.card && L.factory()) L.factory().onPlanApproved(dir, state); // the card is built now; its tier and acceptance are kept
  const PT = require('./flow-parts'); state.parts = PT.keep(dir) || undefined; const filed = PT.file(dir, state); // a split plan: one issue per part (0037)
  return { ok: true, lines: lines.concat(say.done(ctx.cli), IND.modeLine(ind.mode), filed || []) };
}
module.exports = { plan, waits };
