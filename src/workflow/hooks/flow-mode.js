'use strict';
// How a flow runs: "plan" (today: the user approves the plan and the result) or "auto" (the agent approves its own plan after a fresh
// critic signs it, and ships green work to develop). The user picks it every task: a line "Mode: auto" / "Mode: plan" in their answer
// to the questions page, or the whole typed message "flow auto" / "flow plan" (also "Mode: auto" alone) before the plan is approved.
// Only flow-turn.js sets it, from the person's own typed words (flow-said.js), with a receipt; it is kept in the flow state (state.mode).
// A flow with no mode (an old one, or one not picked yet) is Plan mode: never auto.
const MODES = ['plan', 'auto'];
const LINE = /^[ \t]*mode:[ \t]*(auto|plan)[ \t]*$/im; // a line of its own in the answer, any case
/** The mode of a flow: "auto" only when it was picked; anything else is "plan". */
const mode = (state) => (state && state.mode === 'auto' ? 'auto' : 'plan');
/** True when the user picked a mode for this flow. */
const chosen = (state) => !!state && MODES.includes(state.mode);
/** The mode a pasted answer names on a line of its own, or null. */
function fromAnswer(text) { const m = LINE.exec(String(text || '')); return m ? m[1].toLowerCase() : null; }
/** Sets the mode (the caller has checked the words are the user's and leaves the receipt). Returns the line for this turn. */
function set(state, to) {
  state.mode = to;
  return '[flow] The user chose ' + (to === 'auto' ? 'Auto mode: after a fresh critic signs the plan you approve it yourself, every step still runs, and green reviewed work goes to develop.' : 'Plan mode: the user approves the plan and the result, as before.') + ' Say so in one line.';
}
/** The answer to a typed switch after the plan ok: refused, the mode stays. */
const late = (state) => '[flow] The mode was not changed: the plan is already approved, so this flow stays in ' + mode(state) + ' mode. Say so in one line.';
/** Is a pick required to leave the questions? Yes for every real flow. The kit's own tests (AGENTIO_TEST=1, as in flow-loose.js) run
 *  today's rules unless a test asks for the pick (AGENTIO_MODE_REQUIRED=1), so the tests written before modes still hold. */
const required = () => process.env.AGENTIO_TEST !== '1' || process.env.AGENTIO_MODE_REQUIRED === '1';
/** Why the questions phase cannot be left yet, or null. */
const why = (state) => (chosen(state) || !required() ? null : 'no mode is chosen for this task. Ask the user to pick one: a line "Mode: auto" or "Mode: plan" in their answer, or type flow auto / flow plan.');
/** The status line. */
const line = (state) => 'Mode: ' + mode(state) + (chosen(state) ? '' : ' (not chosen yet; Plan mode until then)');
module.exports = { MODES, mode, chosen, fromAnswer, set, late, why, line };
