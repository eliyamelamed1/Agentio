'use strict';
// How a flow runs: "plan" (today: the user approves the plan and the result) or "auto" (the agent approves its own plan after a fresh
// critic signs it, and ships green work to develop). The user picks it every task: "Mode: auto" / "Mode: plan" as the last segment of
// their answer to the questions page (fromAnswer), or the whole typed message "flow auto" / "flow plan" (also "Mode: auto" alone)
// before the plan is first approved.
// Only flow-turn.js sets it, from the person's own typed words (flow-said.js), with a receipt; it is kept in the flow state (state.mode).
// A flow with no mode (an old one, or one not picked yet) is Plan mode: never auto.
// "implement" (the plan page's Implement button, #125): the owner's press approved the plan; it then runs as Plan mode, so the result
// stop waits for the owner before the merge into develop.
const MODES = ['plan', 'auto', 'implement'];
const PART = /^mode:\s*(auto|plan)$/i; // the whole last segment of the answer, any case
const NOTES = /<(system-reminder|system-note)\b[^>]*>[\s\S]*?<\/\1>/gi; // an app's notes are never the user's answer
const AGENT_MODE = /mode:\s*(auto|plan)/i; // that text in a file the agent wrote (questions.json) can reach the copied answer
/** The mode of a flow: "auto" only when it was picked; anything else is "plan". */
const mode = (state) => (state && state.mode === 'auto' ? 'auto' : 'plan');
/** True when the user picked a mode for this flow. */
const chosen = (state) => !!state && MODES.includes(state.mode);
/** The mode a pasted answer names, or null: only as its final segment, the last non-empty line and in it the last " · " part (the
 *  page's joined line ends with it; the page-look page puts it on a line of its own), never a line inside an answer. */
function fromAnswer(text) {
  const lines = String(text || '').replace(NOTES, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const m = lines.length ? PART.exec(lines[lines.length - 1].split(/\s+·\s+/).pop().trim()) : null;
  return m ? m[1].toLowerCase() : null;
}
/** True when the agent-written questions (questions.json parsed: any "mode" word or line break; questions.html: a "Mode: x" text) could carry a pick into the
 *  copied answer, so the answer's mode is then not taken (the user types flow auto / flow plan instead). dir: the project. */
function agentWrote(dir) {
  const fs = require('fs');
  const at = require('./flow-lib').flowDir(dir);
  try {
    // Every string of the parsed file (escapes decoded): a "mode" word anywhere, or a line break, could make or name the pick.
    const strings = [];
    const walk = (v) => (typeof v === 'string' ? strings.push(v) : v && typeof v === 'object' ? Object.values(v).forEach(walk) : null);
    if (fs.existsSync(at + '/questions.json')) walk(JSON.parse(fs.readFileSync(at + '/questions.json', 'utf8'))); // none: no agent text to carry it
    // The page as built (a later rewrite of questions.json must not hide what the user saw): build-page.js puts the questions
    // in a "var QS=<json>;" line, parsed the same way; its visible text is checked for a "Mode: x" too.
    const page = fs.readFileSync(at + '/questions.html', 'utf8');
    // The questions page of the parts (skills/flow/parts/interview.js) holds its data as one "const D=<json>;" line: the questions are D.q.
    const qs = [...page.matchAll(/(?:^|<script>)(?:var QS=|const D = )(.*);$/gm)];
    if (qs.length !== 1) return true; // one data line holds the questions the copied answer is made from; a second is forged
    const data = JSON.parse(qs[0][1]);
    walk(Array.isArray(data.q) ? data.q : data);
    if (strings.some((s) => /\bmode\b/i.test(s) || /[\r\n]/.test(s))) return true;
    if (Array.isArray(data.q)) { const rest = []; const grab = (v) => (typeof v === 'string' ? rest.push(v) : v && typeof v === 'object' ? Object.values(v).forEach(grab) : null); grab({ ...data, q: null }); if (rest.some((s) => /[\r\n]/.test(s))) return true; } // the page's other text: no line break either
    return AGENT_MODE.test(page.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, ' ').replace(/&#x?[0-9a-f]+;|&[a-z]+;/gi, ' '));
  } catch (e) { return true; } // unreadable, or no page: the pick cannot be told from the answer
}
/** Sets the mode (the caller has checked the words are the user's and leaves the receipt). Returns the line for this turn. */
function set(state, to) {
  state.mode = to;
  return '[flow] The user chose ' + (to === 'implement' ? 'Implement: the plan is approved; build it to the end alone, and the result waits for the user before the merge into develop.' : to === 'auto' ? 'Auto mode: after a fresh critic signs the plan you approve it yourself, every step still runs, and green reviewed work goes to develop.' : 'Plan mode: the user approves the plan and the result, as before.') + ' Say so in one line.';
}
/** The answer to a typed switch after the plan ok: refused, the mode stays. */
const late = (state) => '[flow] The mode was not changed: the plan is already approved, so this flow stays in ' + mode(state) + ' mode. Say so in one line.';
/** Is a pick required to leave the questions? Yes for every real flow. The kit's own tests (AGENTIO_TEST=1, as in flow-loose.js) run
 *  today's rules unless a test asks for the pick (AGENTIO_MODE_REQUIRED=1), so the tests written before modes still hold. */
const required = () => process.env.AGENTIO_TEST !== '1' || process.env.AGENTIO_MODE_REQUIRED === '1';
/** Why the questions phase cannot be left yet, or null. */
const why = (state) => (chosen(state) || !required() ? null : 'no mode is chosen for this task. Ask the user to pick one: a line "Mode: auto" or "Mode: plan" in their answer, or type flow auto / flow plan.');
/** The status line. */
const line = (state) => 'Mode: ' + mode(state) + (chosen(state) ? '' : ' (not chosen yet; Plan until then)');
module.exports = { MODES, mode, chosen, fromAnswer, agentWrote, set, late, why, line };
