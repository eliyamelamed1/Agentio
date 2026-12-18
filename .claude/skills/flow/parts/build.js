'use strict';
// The build page, built from build.json data through the parts:
//   buildPage({title, step, current?, tickets: [{id, title, state, role?, skills?, rule?, model?, estimate?}]}) -> full HTML.
//   Left: Building (Now "Step N of 9: <flow step>", Done, Next). Right: Tickets, one row each with its state, the role (agent), the
//   skills it used and the rule that stopped it; the current ticket (data.current, else the first one building) is marked.
//   Nav: stage Build, Interview and Plan done. No foot (the sample has none: the page only reports progress).
const { esc, list, text, sectionHeader, shell, TICK } = require('./index.js');
const { validate } = require('./validate.js');
const { mins } = require('./plan.js');

// the nine steps of the flow, in order (Step N of 9)
const FLOW = ['Interview', 'Plan', 'Tests first', 'Build', 'Simplify', 'Verify', 'Review', 'Retro', 'Explain'];
const SEP = ' \u00b7 ';

const ids = (ts) => ts.map((t) => t.id).join(', ');

const fb = (label, body) => '<div class="fb full"><div class="fbl">' + label + '</div><div class="fbc"><span class="ln">' + esc(body) + '</span></div></div>';

function row(t, i, cur) {
  const meta = [text(t.role) ? 'Role: ' + esc(t.role) : '', list(t.skills).length ? 'Skills: ' + esc(list(t.skills).join(', ')) : ''].filter(Boolean).join(SEP);
  const right = [t.state, text(t.model), typeof t.estimate === 'number' ? mins(t.estimate) : ''].filter(Boolean).map(esc).join(SEP);
  return '<li class="qrow' + (cur ? ' cur' : t.state === 'done' ? ' done' : '') + '" data-ticket="' + esc(t.id) + '" data-state="' + esc(t.state) + '"' + (cur ? ' aria-current="step"' : '') + '>'
    + '<span class="mk">' + (t.state === 'done' ? TICK : i + 1) + '</span>'
    + '<div class="body"><b>' + esc(t.id) + '</b> ' + esc(t.title) + (meta ? '<small>' + meta + '</small>' : '')
    + (text(t.rule) ? '<small class="rule">Stopped by: ' + esc(t.rule) + '</small>' : '') + '</div>'
    + '<span class="sz">' + right + '</span></li>';
}

function buildPage(data) {
  const errs = validate('build', data);
  if (errs.length) throw new Error('build data refused: ' + errs.join('; '));
  const title = text(data.title);
  if (!title) throw new Error('build data refused: title: the title is needed');
  if (typeof data.step !== 'number') throw new Error('build data refused: step: the step is needed');
  const T = list(data.tickets);
  if (!T.length) throw new Error('build data refused: tickets: at least one ticket is needed');
  if (data.current !== undefined && !T.some((t) => t.id === data.current)) throw new Error('build data refused: current: "' + data.current + '" is not a ticket id');
  const curId = data.current !== undefined ? data.current : (T.find((t) => t.state === 'building') || {}).id;
  const done = T.filter((t) => t.state === 'done');
  const waiting = T.filter((t) => t.state === 'waiting');
  const now = 'Step ' + data.step + ' of ' + FLOW.length + ': ' + FLOW[data.step - 1] + (curId !== undefined ? ', ' + curId : '');
  const next = (waiting.length ? ids(waiting) : '') + (data.step < FLOW.length ? (waiting.length ? ', then ' : 'Then ') + FLOW[data.step] : '');
  const left = '<div class="a"><div class="fbg">' + sectionHeader(1, 'Building')
    + fb('Now', now) + fb('Done', done.length ? ids(done) + ' (' + done.length + ' of ' + T.length + ')' : 'Nothing yet') + fb('Next', next || 'Nothing left') + '</div></div>';
  const right = '<div class="b"><div class="fbg">' + sectionHeader(2, 'Tickets') + '</div><ul class="qrows">'
    + T.map((t, i) => row(t, i, t.id === curId)).join('') + '</ul></div>';
  const html = shell({ title: 'Build: ' + title, task: title, stage: 'build', done: ['interview', 'plan'], body: '<div class="cols2">' + left + right + '</div>' });
  return data.look === 'live' ? require('./interview-live.js').stagePage(html, 'build') : html; // opt-in look: the same dress as the interview's
}

module.exports = { buildPage, FLOW };
