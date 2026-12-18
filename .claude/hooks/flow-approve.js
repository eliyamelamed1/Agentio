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
  const say = SAID[by];
  const no = (line) => ({ ok: false, lines: [line] });
  if (by === 'auto' && RP.ready(state)) return no('Nothing was approved: the changed plan (a replan) waits for the user\'s own /flow ok, in Auto mode too.');
  if (!fs.existsSync(L.flowDir(dir) + '/plan.html')) return no(say.noPage);
  const built = (/<meta name="flow-plan" content="([0-9a-f]+)">/.exec(fs.readFileSync(L.flowDir(dir) + '/plan.html', 'utf8')) || [])[1];
  if (built !== L.planHash(dir)) return no(say.stale);
  // Not for a changed plan the loose way showed with no checker rounds (flow-replan.js unsigned): the user's ok is the check.
  // Auto mode has no such ok, so its plan is always signed, the loose way too.
  const ind = by === 'user' && RP.unsigned(state) ? { ok: true, mode: null } : IND.check(dir, state, 'critic');
  if (!ind.ok) return no('Nothing was approved: ' + ind.why);
  // Auto mode has no user ok behind it: a critic the hooks could not see as a separate agent (weak mode) may be the main agent itself.
  if (by === 'auto' && ind.mode !== 'strong') return no('Nothing was approved: auto mode needs a critic the hooks saw as a separate agent (strong mode), and none was. Spawn a fresh critic agent that writes .flow/PLAN-CRITIC.md with the Write tool, then run STATE auto-ok again. ' + IND.RULE + '.');
  const re = state.replan ? RP.apply(dir, state) : null;
  if (re && re.error) return no('Nothing was approved: ' + re.error);
  state.approvals.plan = true;
  state.approvedPlan = L.planHash(dir);
  S.sealPlan(dir, state);
  ctx.receipt(say.what(re));
  ctx.kept(state, 'plan');
  state.userPlan = require('./flow-supervisor').planOf(re ? state.tasks : RP.read(dir, state).tasks); // the last plan approved
  if (re) return { ok: true, lines: [say.changed(re.text) + ' Go on with the work.', ind.mode ? IND.modeLine(ind.mode) : 'No checker signed it (the loose way): a checker\'s notes go to the builders\' briefs and the result page, never into this plan.'] };
  if (state.card && L.factory()) L.factory().onPlanApproved(dir, state); // the card is built now; its tier and acceptance are kept
  const PT = require('./flow-parts');
  state.parts = PT.keep(dir) || undefined;
  const filed = PT.file(dir, state); // a split plan: one issue per part (0037)
  return { ok: true, lines: [say.done(ctx.cli), IND.modeLine(ind.mode)].concat(filed || []) };
}
// ---- the result: the user's /flow ok at the explain stop, or auto mode's STATE auto-ok (the same steps, the same close) ----
const AGAIN = (cli) => ' Fix it and run ' + cli + ' auto-ok again (up to 2 retries; then try another way). Still failing: run ' + cli + ' auto-stop "<why>" and post its CRITICAL line.';
const RSAID = {
  user: {
    noPage: () => 'The user said ok, but there is no explain page yet, so nothing was approved. Build .flow/explain.html and show it.',
    again: 'then ask again', what: 'the result (explain page)',
    done: () => 'The user approved the result. The flow is closed. Say so in one line.',
  },
  auto: {
    noPage: (cli) => 'Nothing was approved: there is no explain page yet. Build .flow/explain.html (PAGE explain), then run ' + cli + ' auto-ok again.',
    again: 'then run STATE auto-ok again', what: 'the result, by auto mode (the user\'s pick)',
    done: () => 'Auto mode approved the result (the user\'s pick: green and reviewed). The flow is closed. Say so in one line.',
  },
};
/** The result stop waits: the explain phase, the result not yet approved. */
const resultWaits = (state) => state.phase === 'explain' && !state.approvals.explain;
/** The checks that come before the seal and kit alarms at the result stop (the clearest line first), or null. */
function resultFirst(root, dir, state, cli) {
  const P = require('./flow-pace');
  const gone = state.depthOk ? [] : P.dropped(root, state.depth);
  if (gone.length) return 'Nothing was approved: ' + P.depthLine(gone);
  const forged = require('./flow-stats').tampered(dir, state); // the stats record must be the one the engine wrote from the timeline
  if (forged) return 'Nothing was approved: ' + forged.replace('flow-state.js stats --rewrite', cli + ' stats --rewrite') + '. Rebuild the explain page, then ask again.';
  const L = require('./flow-lib');
  // A file the work was blocked on is never left open (owner's rule): each is added, then finished, or dropped first.
  if (L.needAdd(state).length) return 'Nothing was approved: the work was blocked on files outside the plan. Type each as its own message: ' + L.addLines(state).join(' · ') + ' (or /flow drop <file>). After the adds, finish them and rebuild the page.';
  const open = L.unfinished(dir, state); // added from the kept list but not changed since: not done yet
  return open.length ? 'Nothing was approved: ' + open.join(', ') + ' was added but has not changed since. Finish it and rebuild the page, or the user drops it (/flow drop <file>).' : null;
}
/** Auto mode at the result stop (issues 125, 128): the files kept to add never wait for a typed line. A kept file the final work never
 *  needed is dropped (state.autoDropped); a kept owner-only file (the safety list) is kept for the owner (state.ownerWaits): the flow
 *  closes and ship opens its pull request without auto-merge, naming it. Changes the state in place; the lines say what happened. */
function autoSettle(state) {
  const keep = L.needAdd(state);
  if (!keep.length) return [];
  const owner = keep.filter((f) => L.SAFETY_FILES.test(f));
  const drop = keep.filter((f) => !owner.includes(f));
  state.needAdd = (state.needAdd || []).filter((f) => !keep.includes(f));
  if (drop.length) state.autoDropped = [...new Set((state.autoDropped || []).concat(drop))];
  if (owner.length) state.ownerWaits = [...new Set((state.ownerWaits || []).concat(owner))];
  return [].concat(drop.length ? 'Dropped by Auto (the final work never needed them): ' + drop.join(', ') : [],
    owner.length ? 'Waits for the owner (only the owner may change it): ' + owner.join(', ') + '. Ship opens the pull request without auto-merge and names it.' : []);
}
/** Auto mode's own checks past the user's: a GREEN last run of the code as it is (green: the flow's verify-ran check), the review passed,
 *  nothing parked that only the user can give (flow-supervisor.js USER_ONLY: a secret, an access, a push or publish, spending, deleting
 *  data). Why not, or null. */
function autoWhy(dir, state, green) {
  if (!green) return 'the last full run is not GREEN for the code as it is (.flow/VERIFY.md). Run STATE verify until it is.';
  // A review still failing after its last round (owner's answer Q3, issue 128): no stop. The flow closes, the explain page leads with the
  // findings (checked in result()), and ship opens the pull request without auto-merge: the merge waits for the owner's look.
  if (state.reviewOpen) state.reviewWaits = 'the review still fails after ' + (state.reviewRounds || 0) + ' rounds' + (state.reviewFindings ? ' (' + state.reviewFindings + ')' : '');
  // The review gate's own check (flow-state.js keeps its mode): retro's records (docs/retro, docs/flow-stats, the decision) change the
  // code after the review, so the record is not checked again here; strong mode only.
  if (state.reviewMode !== 'strong') return 'the review was not seen as written by a separate agent (weak mode: the hooks named no agent in this flow). Spawn the reviewer as a fresh agent that writes .flow/REVIEW.md with the Write tool. ' + IND.RULE + '.';
  // A change after the review is recorded (flow-loose-guard.js late: "after-review"); in auto mode no one sees it, so it is never shipped.
  // Only records since the last review pass count; the engine's own retro records are written by the engine, not through the guard.
  // A file put back exactly as reviewed (the project equals the review's snapshot) clears by itself (issue 128).
  const asReviewed = !!(state.reviewed && state.reviewed.sha === reviewed(dir, state.reviewed.base).sha);
  const late = (state.loosened || []).find((x) => x && x.kind === 'after-review' && String(x.at || '') >= String(state.reviewPassAt || ''));
  if (late && !asReviewed) return 'a change was made after the review (' + late.what + '): auto mode never ships unreviewed code. Have a fresh reviewer review the code as it is (back to review), then auto-ok.';
  // The project as the review saw it (reviewed(), kept at the review pass): any change since, committed or not and of any flow type,
  // but the engine's own records, is unreviewed.
  if (!state.reviewed) return 'no snapshot of the reviewed project was kept at the review pass: auto mode cannot tell that what it ships was reviewed. Have a fresh reviewer pass the review gate again, or run auto-stop.';
  if (state.reviewed.sha !== reviewed(dir, state.reviewed.base).sha) return 'the project changed after the review (not only the engine\'s own records): auto mode never ships unreviewed code. Have a fresh reviewer review it as it is, or run auto-stop.';
  const SUP = require('./flow-supervisor');
  const hit = (state.parked || []).map((p) => [p, SUP.userOnly(p.what + ' ' + p.why)]).find((x) => x[1]);
  return hit ? 'a parked point only the user can give (' + hit[1] + '): "' + hit[0].what + '".' : null;
}
/** Approves the result that waits. by: 'user' (/flow ok) or 'auto' (STATE auto-ok). ctx: { receipt(what), kept(state, kind), cli, root,
 *  homeRepo, green }: green (auto only) is the flow's verify-ran check. Returns { ok, lines, send }: send, the record the caller starts
 *  sending after it writes the state (flow-report.js). On a close the state is written here first, then the slow records. */
function result(dir, state, by, ctx) {
  const say = RSAID[by];
  const no = (line) => ({ ok: false, lines: [line] });
  const read = () => fs.readFileSync(L.flowDir(dir) + '/explain.html', 'utf8');
  if (!fs.existsSync(L.flowDir(dir) + '/explain.html')) return no(say.noPage(ctx.cli));
  const old = require('./flow-stamp').stale(dir, state);
  if (old) return no('Nothing was approved: ' + old + ', ' + say.again + '.'); // extras, unlocks, parked points ... recorded after the page was built
  if (state.reviewOpen && !read().includes('Review: still failing after')) return no('Nothing was approved: the explain page must lead with "Review: still failing after ' + state.reviewRounds + ' rounds" and the open findings' + (state.reviewFindings ? ' of ' + state.reviewFindings : '') + '. Rebuild it (PAGE explain), ' + say.again + '.');
  // Decisions are kept, plans are not: a flow closes only with its decision record or an explicit "none" (flow-state.js decision).
  if (!state.decision) return no('Nothing was approved: this flow has no decision record yet. Run: ' + ctx.cli + ' decision (from .flow/decision.json), or ' + ctx.cli + ' decision --none "<reason>"; rebuild the explain page, ' + say.again + '.');
  const why = by === 'auto' ? autoWhy(dir, state, ctx.green) : null;
  if (why) return no('Nothing was approved: ' + why + AGAIN(ctx.cli));
  state.approvals.explain = true;
  state.active = false;
  state.done = new Date().toISOString();
  // An auto flow (the user's pick, closed by auto-ok or by the user's own ok) ships to the develop branch named NOW; config edits after the
  // close cannot move it (flow-ship.js checks the name against this snapshot).
  const auto = require('./flow-mode').mode(state) === 'auto' || state.mode === 'implement'; // Implement ships to develop too (flow-ship)
  if (auto) state.trunk = require('./flow-ship').developOf(dir, ctx.root);
  ctx.receipt(say.what);
  ctx.kept(state, 'explain');
  require('./flow-timeline').add(dir, { k: 'end', how: 'done' });
  try { L.writeState(dir, state); } catch (e) { /* the write after the record says it */ } // the ok first: a hook killed in the record's slow work cannot lose it
  try { require('./flow-stats').write(dir, ctx.root, state); } catch (e) { /* the record written in retro (STATE decision) stays */ }
  // Auto mode keeps its run in the project (result page and log), the earliest point both exist in full: after the close's end event
  // and the final stats record. The verify ran before auto-ok; STATE ship refuses until the folder is committed.
  let kept = null;
  if (auto) try { state.runDir = require('./flow-stats').writeRun(dir, state); L.writeState(dir, state); kept = 'Result kept: ' + state.runDir + '/ (' + require('./flow-stats').runLine(state) + '). Commit it with the work; ' + ctx.cli + ' ship refuses until it is committed.'; } catch (e) { kept = 'The result folder could not be written (' + String(e.message || e).split('\n')[0] + '): ' + ctx.cli + ' ship refuses until it is.'; }
  const H = require('./flow-home');
  const tail = state.card && L.factory() ? L.factory().onDone(dir, state) : null;
  const inst = ctx.homeRepo && H.same(dir, ctx.homeRepo) ? H.installLine(dir, state) : null;
  const sending = require('./flow-report').onClose(state, dir); // reporting on: the record to send, kept in the state
  // Auto mode: the open points it decided itself (none of them the user's alone) go into the pull request's body.
  const left = by === 'auto' && decided(state).length ? 'Parked points auto mode decided (write each, with what you chose, in the PR body):\n' + decided(state).join('\n') : null;
  const revWaits = by === 'auto' && state.reviewWaits ? 'Waits for the owner: ' + state.reviewWaits + '. Ship opens the pull request without auto-merge; the findings lead the result page.' : null;
  if (revWaits) kept = (kept ? kept + '\n' : '') + revWaits;
  return { ok: true, send: !!sending, lines: [say.done() + (sending ? '\n' + sending : '') + (tail ? '\n' + tail : '') + (inst ? '\n' + inst : '')].concat(kept || [], left || []) };
}
/** The parked points auto mode decided itself (none on the user-only list), one "- what (task): why" line each (the PR body too). */
function decided(state) {
  const SUP = require('./flow-supervisor');
  return (state.parked || []).filter((p) => p && !SUP.userOnly(p.what + ' ' + p.why)).map((p) => '- ' + p.what + ' (' + (p.task || 'the flow') + '): ' + p.why);
}
/** The paths the engine itself writes after the review (STATE decision in retro, auto-ok's run folder, the kit's guide page and lessons). */
function engineRecords(dir) {
  return [require('./flow-decisions').relDir(dir), require('./flow-stats-parts').relDir(dir), 'docs/retro', 'docs/flow-runs', 'docs/guide.html', 'docs/overview.html', '**/LESSONS.md'];
}
/** A snapshot of the project against base (a commit: HEAD at the review pass): its diff, committed or not, and its untracked files, the
 *  flow's folder and the engine's own records left out. { base, sha }. */
function reviewed(dir, base) {
  const cp = require('child_process');
  const crypto = require('crypto');
  const path = require('path');
  const git = (args) => cp.spawnSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  // Not a git work tree with a commit (a plain folder, a home's ignored project): the flow's own tree hash, the records left out.
  const head = git(['rev-parse', 'HEAD']);
  const inGit = head.status === 0 && git(['check-ignore', '-q', '.']).status !== 0;
  if (!inGit) return { base: null, sha: 'tree:' + L.treeHash(dir, engineRecords(dir).filter((p) => !p.includes('*'))) };
  base = base || String(head.stdout || '').trim();
  const glob = (p) => ':(exclude,glob)' + p.replace(/\/+$/, '') + (p.includes('*') || /\.\w+$/.test(p) ? '' : '/**');
  const spec = ['--', '.', ':(exclude).flow'].concat(engineRecords(dir).map(glob));
  const h = crypto.createHash('sha1');
  const diff = base ? git(['diff', '--binary', base].concat(spec)) : { status: 'no commit', stdout: '' };
  h.update(String(diff.status) + '\n' + diff.stdout);
  const others = git(['ls-files', '-o', '--exclude-standard', '-z'].concat(spec));
  for (const f of String(others.stdout || '').split('\0').filter(Boolean).sort()) {
    h.update(f + '\0');
    try { h.update(fs.readFileSync(path.join(dir, f))); } catch (e) { h.update('gone'); }
  }
  return { base, sha: h.digest('hex') };
}
module.exports = { plan, waits, result, resultWaits, resultFirst, autoSettle, decided, reviewed };
