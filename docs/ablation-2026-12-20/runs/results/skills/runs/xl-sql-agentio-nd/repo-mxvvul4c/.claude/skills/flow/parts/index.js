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

module.exports = { esc, icon, list, text, sentence, chip, sectionHeader, table, nav, foot, shell, STAGES, CSS, SCRIPT, TICK };
