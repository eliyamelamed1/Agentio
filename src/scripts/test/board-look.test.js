'use strict';
// The board's look is the owner's decision (src/guides/board/look.md). The template is the one place it lives; these checks fail when a rule of the look drops out of it.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const BOARD = fs.readFileSync(path.join(ROOT, 'docs', 'design', 'board', 'index.html'), 'utf8');
const PAGES = path.join(ROOT, 'docs', 'design', 'pages');

const RULES = {
  'one data place the code fills': /const D=__DATA__;/,
  'header counts: open, waiting for you, working, on hold, updated ago': /'open'[\s\S]*'waiting for you'[\s\S]*'Claude is working on'[\s\S]*'on hold'[\s\S]*updated '\+ago/,
  'type after the number, capitals, coloured by type': /class="ty" style="color:\$\{TC\[x\.type\]/,
  'waiting chip words': /'approve plan':'Review the plan'[\s\S]*'answer interview':'Questions for you'[\s\S]*'browser handoff':'Do in browser'[\s\S]*'approve result':'Check the result'/,
  'waiting chip colours: green, blue, grey': /\.tg\.w\.wa\{[^}]*\}\.tg\.w\.wi\{[^}]*\}\.tg\.w\.wo\{/,
  'waiting only where the owner acts (never Backlog, Todo, Approved (task))': /\['Task enrichment','In progress','Approved \(Result\)','Staging'\]\.includes\(colOf\(x\)\)/,
  'cards ordered by progress, On hold last': /function rk\(x\)\{if\(flags\[x\.n\]\)return 9;/,
  'stacked parts in one frame': /Stacked · '\+f\+' · each part builds on the one above/,
  'step text on a running card': /Step \$\{x\.run\.step\} of \$\{x\.run\.of\}/,
  'right-click menu is Flag, Open in GitHub, Copy': /Open in GitHub/,
  'a full window, closed by Esc': /Escape/,
  'thin round scrollbar': /::-webkit-scrollbar\{[^}]*width:8px/,
};
for (const [name, re] of Object.entries(RULES)) test('Board look: ' + name, () => assert.match(BOARD, re));

test('Board look: nothing the owner removed comes back', () => {
  assert.doesNotMatch(BOARD, /\.card\.sel\{/, 'no selected-card border');
  assert.doesNotMatch(BOARD, /\.card\.now\{/, 'a running card is not tinted');
  assert.doesNotMatch(BOARD, /Move to/, 'no "Move to"');
  assert.doesNotMatch(BOARD, /drag a card to another column, or click it/, 'no long hint under the title');
  assert.match(BOARD, /nb\.classList\.remove\('on'\)/, 'the yellow bar stays off');
});

test('Board look: the action buttons of every stage page sit in the bottom bar, not in the top bar', () => {
  for (const f of ['questions', 'plan', 'result', 'eval-plan', 'eval-questions', 'design-questions', 'build']) {
    const s = fs.readFileSync(path.join(PAGES, f + '.html'), 'utf8');
    const nav = s.slice(s.indexOf('<nav class="topnav"'), s.indexOf('</nav>'));
    assert.doesNotMatch(nav, /class="actions"/, f + ': no buttons in the top bar');
    assert.match(s, /<div class="foot"><div class="actions">/, f + ': buttons in the bottom bar');
  }
});
