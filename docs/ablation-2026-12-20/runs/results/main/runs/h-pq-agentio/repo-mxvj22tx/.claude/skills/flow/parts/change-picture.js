'use strict';
// The "What we change" picture of the plan and the result page (pages.md, modules.json): the repo's boxes with the ones the files touch
// marked
// + (new) or ~ (changed). The drawing is modules-svg.js (the one writer of the pictures); this part only frames it in the compact look.
// changePicture(kind, data, ctx) -> html: kind 'plan' | 'result'; ctx.modules = { m, dir } (a valid modules.json), { none: true } (the
// project
//   has none: one line, not on a research plan), or nothing (no picture, no line). '' where modules-svg.js is not beside the parts.
const { esc } = require('./index.js');

const TITLE = 'What we change';
const NO_FILES = 'No file of this task sits in a box of modules.json.';
// modules-svg.js draws with the old page tokens; here they map onto the look's own
const TOKENS = '<style>.mx-wc,.mx-none{--muted:var(--ink-3);--soft:var(--line-2);--gate:var(--accent);--gateB:var(--accent-soft);--acc:var(--accent);--ok:var(--accent);--okB:var(--accent-soft);--mono:ui-monospace,Menlo,monospace}'
  + '.wchange{margin:0 0 22px}.wchange h2{display:flex;align-items:center;font-size:15px;font-weight:600;margin:0 0 10px}.wchange .i{margin-right:7px}</style>';
const ICON = '<svg class="i" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="5" height="4" rx="1"/><rect x="9" y="9.5" width="5" height="4" rx="1"/><path d="M7 4.5h2.5v5"/></svg>';

function modulesLib() { try { return require('../modules-svg.js'); } catch (e) { return null; } }
const filesOf = (xs) => (Array.isArray(xs) ? xs : []).flatMap((t) => (t && Array.isArray(t.files) ? t.files : []));

function changePicture(kind, data, ctx) {
  const mo = ctx && ctx.modules;
  const M = mo ? modulesLib() : null;
  if (!M) return '';
  const type = (ctx && ctx.type) || (data && data.type);
  let inner;
  if (mo.none) inner = kind === 'plan' && type === 'research' ? '' : M.NO_MODULES;
  else if (mo.m) inner = M.changeFigure(mo.m, filesOf(kind === 'plan' ? data.tasks : data.changes), mo.dir, 'wc') || '<p class="mx-none">' + esc(NO_FILES) + '</p>';
  else inner = '';
  return inner ? TOKENS + '<section class="wchange" id="wchange"><h2>' + ICON + esc(TITLE) + '</h2>' + inner + '</section>' : '';
}

module.exports = { changePicture, TITLE };
