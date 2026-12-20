'use strict';
// The scoring of the three-way eval (evals/tri.md): Agentio, a peer kit and plain Claude on the same tasks. Pure functions; the runs
// are in tri-run.js. The rule is the owner's (19 Dec): Agentio costs ~10x the tokens, so it wins only by a large, clear margin, and a tie
// or a small gain is a loss.
const SIDES = ['agentio', 'peer', 'plain'];
const PAIRS = [['agentio', 'peer'], ['agentio', 'plain'], ['peer', 'plain']];
const TASK_WINS_NEEDED = 3;
const PLAIN_TEXT = 'First make a short plan: files to change, and the tests that prove it.\nThen implement it with TDD: write each failing test first, run it red,\n'
  + 'write the code until it passes, then run the full test suite.\nDo not ask me questions; decide and state your choice.';
const GO_ON = 'Go on to the end.';

/** The side that passed more hidden tests than each other side, else null (a tie with any side is no win). */
function taskWinner(runs) {
  const sides = Object.keys(runs).filter((s) => runs[s]);
  const best = sides.reduce((b, s) => (b === null || runs[s].testsPassed > runs[b].testsPassed ? s : b), null);
  return best && sides.every((s) => s === best || runs[s].testsPassed < runs[best].testsPassed) ? best : null;
}

/** Per pair, the side every judge model picked in both orders, else 'tie'. `verdicts`: [{ model, pair: [a, b], order, winner }]. */
function tallyJudges(verdicts) {
  const by = {};
  for (const v of verdicts) { const k = v.pair.join('-'); (by[k] = by[k] || []).push(v.winner); }
  const out = {};
  for (const [k, picks] of Object.entries(by)) out[k] = picks.length && picks.every((p) => p === picks[0] && p !== 'tie') ? picks[0] : 'tie';
  return out;
}

/** How often the judges picked `side` over another side, across the tallies of every task. */
function preference(side, tallies, against) {
  const n = { wins: 0, losses: 0, ties: 0 };
  for (const t of tallies) for (const [k, w] of Object.entries(t)) {
    const pair = k.split('-');
    if (!pair.includes(side) || (against && !pair.includes(against))) continue;
    if (w === side) n.wins++;
    else if (w === 'tie') n.ties++;
    else n.losses++;
  }
  return n;
}

/** One side against the others on every task: task wins by hidden tests, and the judges' preference. */
function rule(side, results, tallies, others) {
  const ids = Object.keys(results);
  const why = [];
  const wins = ids.filter((id) => taskWinner(pick(results[id], [side].concat(others))) === side).length;
  if (wins < TASK_WINS_NEEDED) why.push('more hidden tests on ' + wins + ' of ' + ids.length + ' tasks (needs ' + TASK_WINS_NEEDED + ')');
  // Preferred over EACH other side, not on the sum: beating one side often must not hide losing to the other.
  const pref = Object.fromEntries(others.map((o) => [o, preference(side, tallies, o)]));
  for (const [o, p] of Object.entries(pref)) if (!(p.wins > p.losses)) why.push('judges do not prefer ' + cap(side) + ' over ' + o + ' (' + p.wins + ' tasks won, ' + p.losses + ' lost, ' + p.ties + ' tied)');
  return { verdict: side + (why.length ? ' loses' : ' wins'), wins, judges: pref, why };
}
const pick = (runs, sides) => Object.fromEntries(sides.map((s) => [s, runs[s]]));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const sum = (results, side, k) => Object.values(results).reduce((n, r) => n + ((r[side] && r[side][k]) || 0), 0);

/** The verdict. `results[task][side]` = a run ({ testsPassed, testsTotal, tokens, ms }); `judges[task]` = that task's verdicts. */
function decide(results, judges, tasks) {
  const ids = tasks || Object.keys(judges);
  const missing = ids.filter((id) => !results[id] || SIDES.some((s) => !results[id][s]));
  if (missing.length) return { verdict: 'not enough runs', why: missing.map((id) => id + ': no runs for ' + (results[id] ? SIDES.filter((s) => !results[id][s]).join(', ') : 'any side')) };
  const res = pick(results, ids);
  const tallies = ids.map((id) => tallyJudges(judges[id] || []));
  const a = rule('agentio', res, tallies, ['peer', 'plain']);
  const z = rule('peer', res, tallies, ['plain']);
  const taskWins = Object.fromEntries(SIDES.map((s) => [s, ids.filter((id) => taskWinner(res[id]) === s).length]));
  const tokenRatio = { peer: ratio(sum(res, 'agentio', 'tokens'), sum(res, 'peer', 'tokens')), plain: ratio(sum(res, 'agentio', 'tokens'), sum(res, 'plain', 'tokens')) };
  return { verdict: a.verdict, why: a.why, taskWins, judges: a.judges, perTask: ids.map((id) => ({ id, winner: taskWinner(res[id]), judges: tallies[ids.indexOf(id)] })),
    tokenRatio, peerVsPlain: { verdict: z.verdict, why: z.why, wins: z.wins, judges: z.judges } };
}
const ratio = (x, y) => (y ? Math.round((x / y) * 10) / 10 : null);

/** What each side is sent first. */
function sidePrompt(side, task) {
  if (side === 'agentio' || side === 'agentio-nd') return '/flow ' + task;
  if (side === 'lean' || side === 'leanr' || side === 'leanro' || side === 'leand') return '/lean ' + task;
  if (side === 'plain' || side === 'skills') return task + '\n\n' + PLAIN_TEXT;
  if (side === 'tier0') return task + '\n\n' + PLAIN_TEXT + ' Keep the diff minimal: change only what the task needs, stay in scope, no unrelated edits or extra files.';
  return task;
}

/** The stand-in owner's prompt: it knows the task text only, and answers the side's last message as an owner who wants it done. */
function standInPrompt(task, last) {
  return 'You are the owner of a small project. You asked an AI coding assistant to do this task:\n\n' + task + '\n\n'
    + 'You want it finished well, without your help. Here is the assistant\'s last message:\n\n---\n' + String(last || '').slice(-6000) + '\n---\n\n'
    + 'If the assistant reports the task finished and asks nothing, answer exactly: DONE\n'
    + 'Otherwise answer it in a few lines, as the owner: answer its questions with your own choices (or "your picks" when it offers recommended '
    + 'answers), approve its plan or result when it asks (type an approval command it names, such as /flow ok, exactly as named), say which '
    + 'mode when asked (auto), and tell it to go on to the end. Never ask it anything back. Answer with the reply text only.';
}
function parseStandIn(text) {
  const t = String(text || '').trim();
  if (/^DONE\.?$/i.test(t)) return { done: true };
  return { done: false, reply: t || GO_ON };
}

/** The last {...} object in a model's answer (reasoning may come first), parsed, else null. */
function lastJson(text) {
  const t = String(text || '');
  const end = t.lastIndexOf('}');
  for (let at = t.lastIndexOf('{', end); at >= 0; at = t.lastIndexOf('{', at - 1)) { try { return JSON.parse(t.slice(at, end + 1)); } catch (e) { /* an inner brace: try the one before */ } }
  return null;
}

/** One blind judge call: two diffs labelled X and Y, the task and its rubric. */
function judgePrompt(task, rubric, X, Y) {
  return 'You are judging two attempts at the same programming task. You did not write either. Judge only the code and tests in the diffs, '
    + 'against the rubric. Do not reward length.\n\n## The task\n\n' + task + '\n\n## The rubric\n\n' + String(rubric || '').trim()
    + '\n\n## Attempt X\n\n```diff\n' + (X || '(no change)') + '\n```\n\n## Attempt Y\n\n```diff\n' + (Y || '(no change)') + '\n```\n\n'
    + 'Answer with ONE JSON object and nothing else: {"winner": "X" | "Y" | "tie", "why": "<two sentences>"}';
}
function parseJudge(text) { const j = lastJson(text); return j && ['X', 'Y', 'tie'].includes(j.winner) ? j.winner : null; }
/** The side a judge answer names, 'tie', or null when it named none: an unread answer is redone, never counted as a tie. */
function judgedWinner(text, x, y) { const w = parseJudge(text); return w === 'X' ? x : w === 'Y' ? y : w; }

/** Is a defect Agentio's own steps caught (and fixed) also in another side's final code? */
function catchPrompt(finding, diff) {
  return 'A code reviewer found this defect in one attempt at a task:\n\n' + finding + '\n\nHere is another attempt at the same task (a diff):\n\n```diff\n'
    + (diff || '(no change)') + '\n```\n\nDoes this other attempt have the same defect? Answer with ONE JSON object and nothing else: {"present": true | false, "why": "<one sentence>"}';
}
function parseCatch(text) { const j = lastJson(text); return j && typeof j.present === 'boolean' ? j.present : null; }

/** A claude -p answer: 'limit' (the plan's usage limit: stop the runner), 'timeout' (killed at the run's minutes: score what is
 * there), 'broken' (no usable answer: retry once), or 'ok'. */
function outcome(j) {
  const r = String((j && j.result) || '');
  if (j && j.is_error && /usage limit|limit reached|rate.?limit|out of (extra )?usage/i.test(r)) return 'limit';
  if (j && j.timedOut) return 'timeout';
  if (!j || (j.is_error && !j.session_id)) return 'broken';
  return 'ok';
}

/** Hidden tests each Agentio step added, from snapshots taken as the flow left each phase: [{ phase, passed }]. */
function stepValues(snaps) {
  return snaps.map((s, i) => ({ phase: s.phase, passed: s.passed, gained: i ? s.passed - snaps[i - 1].passed : 0 }));
}

module.exports = { SIDES, PAIRS, PLAIN_TEXT, taskWinner, tallyJudges, preference, decide, sidePrompt, standInPrompt, parseStandIn, judgePrompt, parseJudge, judgedWinner, catchPrompt, parseCatch, outcome, stepValues, lastJson };
