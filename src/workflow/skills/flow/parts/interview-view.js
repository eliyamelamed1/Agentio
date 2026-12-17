'use strict';
// The interview's view functions: PURE (data in, HTML text out), and written so the SAME source runs twice:
// parts/interview.js calls them to build the page a reader gets before any script runs, and embeds their source in the page,
// where the script calls them again on every click. So the page cannot drift from the markup the golden pins.
// Rules for this file: each function uses only its arguments, the other functions here and the consts below
// (parts/interview.js writes those consts into the page too); no `require`, no module state.
const GROUPS = ['Behavior', 'Scope', 'Verification', 'Cost & limits'];
const GROUP_COLOR = { Behavior: '#4a4fd6', Scope: '#1f7a70', Verification: '#7a4b86', 'Cost & limits': '#8a5a1f' };
const SVG_OPEN = '<svg class="i" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const IC_CHECK = SVG_OPEN + '<path d="M3.5 8.3l2.8 2.8 6.2-6.4"/></svg>';
const IC_DOT = SVG_OPEN + '<circle cx="8" cy="8" r="2.6" fill="currentColor" stroke="none"/></svg>';
const IC_X = SVG_OPEN + '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';

function escHtml(s) {
  const m = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return m[c]; });
}

// the order the stepper and "Question N of M" use: by group (the fixed four), then in the order the questions were added,
// so a follow-up (always added last) is the last of its group
function showOrder(Q) {
  return Q.map(function (q, k) { return k; }).sort(function (a, b) { return GROUPS.indexOf(Q[a].sec) - GROUPS.indexOf(Q[b].sec) || a - b; });
}

// the label of an answer: a picked option's title, or the owner's own words
function answerLabel(q, a) { return typeof a === 'string' ? a : a === null ? '' : q.opts[a].t; }

// the stepper list: group headings, then one row per question. ans[k] is null, an option index or the owner's own text;
// TH[k] is the chat of question k; now (ms) times the fading "new" mark of a question added live
function stepperHtml(Q, order, ans, cur, TH, now) {
  const E = escHtml;
  return order.map(function (k, p) {
    const q = Q[k];
    const a = ans[k];
    const on = k === cur;
    const done = a !== null && !on;
    const lab = answerLabel(q, a);
    const chip = a === null ? '<span class="achip empty">not answered</span>' : '<span class="achip" title="' + E(lab) + '">' + E(lab) + '</span>';
    const th = TH[k] || [];
    const rep = th.filter(function (m) { return m.who === 'Claude'; }).length;
    const pend = th.length && th[th.length - 1].who === 'You';
    const asked = rep || pend
      ? '<button type="button" class="achip asked" data-q="' + k + '" aria-label="Open question ' + (p + 1) + ' thread">'
        + [rep ? rep + (rep === 1 ? ' reply' : ' replies') : '', pend ? 'Claude is answering' : ''].filter(Boolean).join(' · ') + '</button>' : '';
    const fresh = q.addedAt ? '<span class="newmark" style="animation-delay:' + Math.max(0, 6 - (now - q.addedAt) / 1000) + 's">new</span>' : '';
    const head = p === 0 || Q[order[p - 1]].sec !== q.sec
      ? '<li class="sechead" style="color:' + (GROUP_COLOR[q.sec] || 'inherit') + '">' + E(q.sec) + '</li>' : '';
    return head + '<li class="' + (on ? 'cur' : done ? 'done' : 'todo') + '"' + (on ? ' aria-current="step"' : '') + '><span class="mk">'
      + (on ? IC_DOT : done ? IC_CHECK : p + 1) + '</span><span><span class="lbl">' + (p + 1) + ' · ' + E(q.short) + fresh + '</span>' + chip + asked + '</span>'
      + (done ? '<button type="button" class="link" data-q="' + k + '" aria-label="Change answer ' + (p + 1) + '">Change</button>' : '<span></span>') + '</li>';
  }).join('');
}

// the options of one question as the flat list, then the "write my own answer" row. picked: null, an index or own text.
// An option's img is inline svg that parts/validate.js already checked.
function optionsHtml(q, picked, own) {
  const E = escHtml;
  return q.opts.map(function (o, k) {
    return '<button type="button" class="opt' + (picked === k ? ' sel' : '') + '" data-k="' + k + '" aria-pressed="' + (picked === k) + '">'
      + '<span class="radio" aria-hidden="true"></span><span><span class="t">' + E(o.t) + (o.rec ? '<span class="rec">Recommended</span>' : '')
      + '</span><span class="d">' + E(o.d || '') + '</span></span>' + (o.img ? '<span class="im" aria-hidden="true">' + o.img + '</span>' : '') + '</button>';
  }).join('')
    + '<div class="opt own' + (typeof picked === 'string' ? ' sel' : '') + '"><span class="radio" aria-hidden="true"></span>'
    + '<input id="own" type="text" placeholder="Write my own answer" aria-label="Write my own answer" value="' + E(own) + '">'
    + '<button type="button" class="btn btn-secondary" id="ownok">Use</button></div>';
}

// "Question N of M · Group" for the question k (N = its place in the stepper)
function questionLabel(Q, order, k) { return 'Question ' + (order.indexOf(k) + 1) + ' of ' + Q.length + ' · ' + Q[k].sec; }

const FUNCTIONS = [escHtml, showOrder, answerLabel, stepperHtml, optionsHtml, questionLabel];
const CONSTS = [
  'const GROUPS = ' + JSON.stringify(GROUPS) + ';', 'const GROUP_COLOR = ' + JSON.stringify(GROUP_COLOR) + ';',
  'const IC_CHECK = ' + JSON.stringify(IC_CHECK) + ';', 'const IC_DOT = ' + JSON.stringify(IC_DOT) + ';', 'const IC_X = ' + JSON.stringify(IC_X) + ';',
].join('\n');

module.exports = { GROUPS, GROUP_COLOR, IC_CHECK, IC_DOT, IC_X, escHtml, showOrder, answerLabel, stepperHtml, optionsHtml, questionLabel, FUNCTIONS, CONSTS };
