'use strict';
// The interview page, built from questions.json data (pages.md "questions.json") through the parts:
//   interviewPage(data) -> full HTML.   Left: the stepper of every question in 4 groups. Right: the current question,
//   the options as the flat list (with their pictures, pros and cons, the pick marked Recommended), the chat dock.
// A question without `group` goes in the first group. `followUps` (questions Claude added) join the END of their group.
// The certainty rule and the follow-up prompt are pure functions here; the page's script runs the very same source.
const { esc, icon, sectionHeader, shell, marksHtml } = require('./index.js');
const { validate } = require('./validate.js');
const view = require('./interview-view.js');
const { runtime } = require('./interview-script.js');

const GROUPS = view.GROUPS;
const CERT_GOAL = 90; // "Claude is N% sure": from this, Claude asks nothing more ("Enough to plan")
const MAX_EXTRA = 12; // follow-ups per interview

// -> {line, enough, canAdd}: the certainty line to show, whether it is enough to plan, whether one more follow-up may be added
function followUpState(s) {
  const sure = s && typeof s.sure === 'number' && s.sure === s.sure ? Math.max(0, s.sure) : null;
  const enough = sure !== null && sure >= CERT_GOAL;
  return {
    line: sure === null ? '' : enough ? 'Enough to plan' : 'Claude is ' + Math.floor(sure) + '% sure',
    enough,
    canAdd: !enough && !(s && s.count >= MAX_EXTRA),
  };
}

// the prompt the page sends to Claude after an answer: say how sure you are, and add ONE question only below the goal
function followUpPrompt(p) {
  return 'The task: "' + p.task + '".\n\nQuestions already on the page:\n' + p.asked.map(function (t) { return '- ' + t; }).join('\n')
    + '\n\nThe owner just answered or wrote, on "' + p.on + '": ' + p.said
    + '\n\nFirst say how sure you are (0-100) that you understand the task well enough to plan it, given every answer so far. At ' + CERT_GOAL
    + ' or more, ask nothing more. Below that, does ONE new decision that none of the questions above covers raise your certainty most? If not, return {"sure": n, "q": null}. If yes, return {"sure": n, "q": {"sec": '
    + GROUPS.map(function (g) { return '"' + g + '"'; }).join('|')
    + ', "title": short question, "hint": one short line or "", "short": 2-3 words, "opts": [2-3 options {"t": short, "d": "pro. con.", "rec": true on exactly one}]}}. Plain words, no jargon.';
}

const stripDot = (s) => String(s).replace(/\s*\.\s*$/, '');
// "+ pro; pro. − con; con." (the approved one-line form); the older gives/costs read the same way
function optionLine(o) {
  const pros = (o.pros || (o.gives ? [o.gives] : [])).map(stripDot).filter(Boolean);
  const cons = (o.cons || (o.costs ? [o.costs] : [])).map(stripDot).filter(Boolean);
  return (pros.length ? '+ ' + pros.join('; ') + '.' : '') + (cons.length ? (pros.length ? ' ' : '') + '− ' + cons.join('; ') + '.' : '');
}
// one question as the page's script holds it; fields are set one by one so key order never changes the bytes
function toQ(q, extra) {
  const out = {};
  out.sec = q.group || GROUPS[0];
  out.title = q.question;
  out.hint = q.example || '';
  out.short = q.label || q.key || String(q.question).slice(0, 40);
  out.opts = (q.options || []).map((o) => {
    const rec = o.id === q.pick;
    const r = {};
    r.t = o.title;
    r.d = optionLine(o) + (rec && q.pickWhy ? (optionLine(o) ? ' ' : '') + q.pickWhy : '');
    r.rec = rec;
    if (o.img) r.img = o.img;
    return r;
  });
  if (extra) out.extra = true;
  return out;
}

// JSON that is safe inside <script>: no "<", no line separators
const jsonScript = (x) => JSON.stringify(x).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const check = (id) => ('<section><h2>' + icon(id === 'build'
  ? '<path d="M8 1.8l5 2v3.8c0 3-2.2 5.3-5 6.6-2.8-1.3-5-3.6-5-6.6V3.8z"/><path d="M5.8 8l1.6 1.6 3-3.2"/>' : '<circle cx="8" cy="8" r="6"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/>')
  + (id === 'build' ? 'Check' : 'Not doing') + '</h2><ul class="' + (id === 'build' ? 'dots' : 'nd') + '" id="' + (id === 'build' ? 'build' : 'notdoing') + '"></ul></section>');
const CHECK_VIEW = '<div id="check-view" hidden><p class="morebar" id="more" hidden><span id="moretxt"></span><button type="button" class="link" id="morego">Go to it</button></p>'
  + check('build') + check('notdoing') + '<p class="status-line" id="copied" role="status"></p><textarea class="copybox" id="copybox" readonly hidden aria-label="Text to copy"></textarea></div>';
const DOCK = '<div class="thread" id="thread"></div><div class="wbox"><textarea id="wtext" rows="1" placeholder="Write to Claude — ask or add anything" aria-label="Write to Claude"></textarea>'
  + '<button class="sendbtn" type="button" id="wsend" aria-label="Send" title="Send">' + icon('<path d="M2.5 8l11-5.5-4 11-2-4.5z"/><path d="M7.5 9l6-6.5"/>') + '</button></div>'
  + '<p class="wait" id="wwait" hidden>Claude is answering…</p>';
const BUTTONS = [{ label: 'Back', id: 'back' }, { label: 'Use recommended', id: 'unsure' }, { label: 'Plan', id: 'plan', kind: 'secondary', hidden: true }, { label: 'Auto mode', id: 'auto', kind: 'primary', hidden: true }];

// A factory card's round (pages.md "questions.json"): the understanding score 0-100 with a thin bar (its goal marked) and what is still
// unknown; the lines the decisions index already settles, folded as "Already decided: N — not asked again". Empty when absent.
const SCORE_MAX = 100;
const pct = (n) => Math.max(0, Math.min(SCORE_MAX, Math.round(n)));
function understandingHtml(u) {
  if (!u || typeof u.score !== 'number') return '';
  const s = pct(u.score);
  const goal = typeof u.bar === 'number' ? pct(u.bar) : null;
  const unknown = (u.unknown || []).filter(Boolean);
  return '<div class="fb full" data-understanding="' + s + '"><div class="fbc"><span class="ln"><b>Understanding: ' + s + '/' + SCORE_MAX + '</b>'
    + (goal === null ? '' : ' <span class="muted">· enough from ' + goal + '</span>') + '</span>'
    + '<div role="img" aria-label="' + esc('Understanding ' + s + '%' + (goal === null ? '' : ' · bar ' + goal + '%')) + '" style="position:relative;height:4px;margin:6px 0;border-radius:2px;background:var(--line-2)">'
    + '<div style="height:4px;border-radius:2px;width:' + s + '%;background:var(--accent)"></div>'
    + (goal === null ? '' : '<div style="position:absolute;top:-2px;left:' + goal + '%;width:1px;height:8px;background:var(--ink-3)"></div>') + '</div>'
    + (unknown.length ? '<span class="ln muted">Still unknown:</span><ul class="dots">' + unknown.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '')
    + '</div></div>';
}
function decidedHtml(decided) {
  const lines = (decided || []).filter(Boolean);
  if (!lines.length) return '';
  return '<details class="fb full" data-decided="' + lines.length + '" style="margin:0;border:0;background:none"><summary>Already decided: ' + lines.length
    + ' — not asked again</summary><ul class="dots">' + lines.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></details>';
}

// the data the page's script holds (the const D), from data that already passed validate()
function pageData(data) {
  const follow = (data.followUps || []).slice(0, MAX_EXTRA);
  const Q = (data.questions || []).map((q) => toQ(q, false)).concat(follow.map((q) => toQ(q, true)));
  const rb = data.readBack || {};
  return { title: data.title || 'Interview', sure: typeof data.sure === 'number' ? data.sure : null, who: rb.who || '', examples: rb.examples || [], notDoing: rb.notDoing || [], q: Q };
}

// ctx (optional) = { markName }: the project in a home, named in the marks' lines
// Every page is built below, then dressed in the live look (parts/interview-live.js); `look: "live"` in an older file changes nothing
function interviewPage(data, ctx) {
  const errs = validate('questions', data);
  if (errs.length) throw new Error('interview data refused: ' + errs.join('; '));
  if (!(data.questions || []).length) throw new Error('interview data refused: questions: at least one question is needed');
  return require('./interview-live.js').livePage(data, ctx, plainPage, pageData); // the look the owner shaped, on every page (18 Dec)
}

function plainPage(data, ctx) {
  const D = pageData(data);
  const Q = D.q;
  const follow = Q.filter((q) => q.extra);
  const title = D.title;
  const order = view.showOrder(Q);
  const cur = order[0];
  const q = Q[cur];
  const stepper = view.stepperHtml(Q, order, Q.map(() => null), cur, {}, 0);
  const und = understandingHtml(data.understanding) + decidedHtml(data.decided);
  const top = D.who || und;
  const left = (top ? '<div class="fbg tasknote">' + sectionHeader(1, 'Understand') + (D.who ? '<div class="fb full"><div class="fbl">'
    + icon('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.5"/>') + 'Who</div><div class="fbc"><span class="ln">' + esc(D.who) + '</span></div></div>' : '') + und + '</div>' : '')
    + '<div class="fbg">' + sectionHeader(top ? 2 : 1, 'Questions') + '</div><ol class="stepper" id="steps">' + stepper + '</ol>' + marksHtml('interview', ctx && ctx.markName);
  const right = '<div class="qcard"><div id="ask-view"><p class="qnum" id="qnum">' + esc(view.questionLabel(Q, order, cur))
    + '<span class="cert" id="cert">' + esc(followUpState({ sure: D.sure, count: follow.length }).line) + '</span></p>'
    + '<p class="lead" id="qtitle">' + esc(q.title) + '</p><p class="qhint" id="qhint"' + (q.hint ? '' : ' hidden') + '>' + esc(q.hint) + '</p>'
    + '<div class="opts" id="opts" role="group" aria-labelledby="qtitle">' + view.optionsHtml(q, null, '') + '</div></div>' + CHECK_VIEW + DOCK + '</div>';
  const script = ['const D = ' + jsonScript(D) + ';', 'const CERT_GOAL = ' + CERT_GOAL + ', MAX_EXTRA = ' + MAX_EXTRA + ';', view.CONSTS]
    .concat(view.FUNCTIONS.map((f) => f.toString()), [followUpState.toString(), followUpPrompt.toString(), '(' + runtime.toString() + ')();']).join('\n');
  return shell({ title, task: title, stage: 'interview', done: [], body: '<div class="cols2"><div class="a">' + left + '</div><div class="b">' + right + '</div></div>', buttons: BUTTONS, script });
}

module.exports = { interviewPage, followUpState, followUpPrompt, GROUPS, GOAL: CERT_GOAL, MAX_FOLLOW_UPS: MAX_EXTRA };
