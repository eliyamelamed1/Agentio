'use strict';
// The parts library: stage pages are composed from these functions only, from data. Same data in any key
// order gives the same bytes (every function reads its fields by name; nothing walks Object.keys).
const fs = require('fs');
const path = require('path');

const STAGES = ['interview', 'plan', 'build', 'result'];
const LABELS = { interview: 'Interview', plan: 'Plan', build: 'Build', result: 'Result' };
const CSS = fs.readFileSync(path.join(__dirname, 'look.css'), 'utf8');
const SCRIPT = require('./page.js');
// Geist is embedded once (read once, a data: URI) so the look matches with no network; its licence sits next to it (fonts/OFL.txt)
const FONT = '@font-face{font-family:"Geist";font-style:normal;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,'
  + fs.readFileSync(path.join(__dirname, 'fonts', 'Geist-Variable.woff2')).toString('base64') + ') format("woff2")}';

const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ENT[c]);
const icon = (inner) => '<svg class="i" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
const list = (x) => (Array.isArray(x) ? x : []);
const text = (x) => (typeof x === 'string' ? x.trim() : '');
const sentence = (items) => { const s = items.filter(Boolean).map((x) => String(x).replace(/\s*\.\s*$/, '')).join('. '); return s ? s + '.' : ''; };

// chip('text', {warn}) or chip({text, warn})
function chip(text, opts) {
  const o = text && typeof text === 'object' ? text : Object.assign({}, opts, { text });
  return '<span class="chip' + (o.warn ? ' warn' : '') + '">' + esc(o.text) + '</span>';
}

const sectionHeader = (num, text) => '<div class="fsec s' + esc(num) + '"><span class="sn">' + esc(num) + '</span>' + esc(text) + '</div>';

// a cell is text (escaped) or {html} (already built from parts)
const cell = (c) => (c && typeof c === 'object' && 'html' in c ? c.html : esc(c));
function table(t) {
  const head = t.head || [];
  const rows = t.rows || [];
  return '<table class="tbl"><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
    + rows.map((r) => '<tr>' + r.map((c) => '<td>' + cell(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
}

const TICK = '<svg viewBox="0 0 8 8" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 4.2l1.8 1.8 3.2-3.8"/></svg>';
function nav(n) {
  const done = n.done || [];
  const li = STAGES.map((s) => {
    const cur = s === n.stage;
    const cls = cur ? 'cur' : done.indexOf(s) >= 0 ? 'done' : '';
    return '<li' + (cls ? ' class="' + cls + '"' : '') + '><span class="ic">' + (cls === 'done' ? TICK : '') + '</span>'
      + '<a href="#" data-stage="' + s + '"' + (cur ? ' aria-current="step"' : '') + '>' + LABELS[s] + '</a></li>';
  }).join('');
  return '<nav class="topnav" aria-label="Task"><h1>' + esc(n.task) + '</h1><ol class="steps-nav" aria-label="Stages">' + li + '</ol></nav>';
}

// buttons: [{label, id?, kind?: 'primary'|'secondary', hidden?}]
function foot(buttons) {
  const b = (buttons || []).map((x) => '<button class="btn btn-' + (x.kind === 'primary' ? 'primary' : 'secondary') + '" type="button"'
    + (x.id ? ' id="' + esc(x.id) + '"' : '') + (x.hidden ? ' hidden' : '') + '>' + esc(x.label) + '</button>').join('');
  return '<div class="foot"><div class="actions">' + b + '</div></div>';
}

// body is html built from the parts above; the title, task and buttons are plain text; script (optional) is the page's own
// script text, run after the one script
function shell(d) {
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>' + esc(d.title) + '</title><style>' + FONT + CSS + '</style></head><body><div class="page"><main>'
    + nav({ task: d.task, stage: d.stage, done: d.done }) + '<div class="inner">' + (d.body || '') + '</div>'
    + ((d.buttons || []).length ? foot(d.buttons) : '') + '</main></div><script>' + SCRIPT + '</script>' + (d.script ? '<script>' + d.script + '</script>' : '') + '</body></html>\n';
}

// The user's page marks (pages.md): four lines to copy above the approval line of a page (clear, long:, unclear:, missing:), plain HTML
// (a click selects a whole line). The engine keeps a pasted one for the page of its stop, never as an approval. `name` is the project's
// name in a home, so a mark is never refused for naming none. The result page's come first and say to mark before the ok, which closes the
// flow.
const MARK_LINES = [['clear', 'Clear', ''], ['long', 'Too long', 'what was too long'], ['unclear', 'Unclear', 'what was unclear'], ['missing', 'Missing something', 'what was missing']];
const MARK_HEAD = { first: 'Mark this page first: your ok closes the flow and sends its report, so a mark typed after it is not kept.', later: 'How did this page read? Mark it before your ok if you like: no mark is fine.' };
const MARK_CSS = '<style>.pmarks{border:1px solid var(--line);border-radius:var(--radius);padding:9px 12px;margin:0 0 16px;font-size:13.5px;line-height:1.45}.pmarks.first{border-color:var(--accent)}'
  + '.pmarks>b{display:block;font-size:14px;font-weight:600}.pmarks>p{margin:2px 0 6px;color:var(--ink-2)}.pmarks ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}'
  + '.pmarks code{user-select:all;-webkit-user-select:all;cursor:text;padding:2px 7px;border:1px solid var(--line);border-radius:6px;background:var(--line-2);font:12.5px ui-monospace,Menlo,monospace;overflow-wrap:anywhere}.pmarks li span{color:var(--ink-3)}</style>';
function marksHtml(page, name) {
  const first = page === 'result';
  const who = typeof name === 'string' ? name.trim() : '';
  const lead = 'flow page ' + (who ? who + ' ' : '');
  return MARK_CSS + '<div class="pmarks' + (first ? ' first' : '') + '" id="marks" data-page="' + esc(page) + '" role="group" aria-label="Mark this page"><b>' + esc(first ? MARK_HEAD.first : MARK_HEAD.later) + '</b>'
    + '<p>Click a line, copy it, add your words after the colon, paste it in the chat. A mark approves nothing' + (first ? '; no mark is fine' : '') + '.</p><ul>'
    + MARK_LINES.map(([k, label, hint]) => '<li data-page-mark="' + k + '"><code>' + esc(lead + k + (hint ? ':' : '')) + '</code> ' + esc(label) + (hint ? ' <span>then ' + esc(hint) + '</span>' : '') + '</li>').join('') + '</ul></div>';
}

module.exports = { esc, icon, list, text, sentence, chip, sectionHeader, table, nav, foot, shell, marksHtml, STAGES, CSS, SCRIPT, TICK };
