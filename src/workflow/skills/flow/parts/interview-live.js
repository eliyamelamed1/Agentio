'use strict';
// The "live" look of every page (owner, 18 Dec: the default; `"look": "live"` in an older file changes nothing). Optional `he`, the Hebrew
// text of the fields
// it overrides, same shape). parts/interview.js builds the plain page, and livePage() dresses it:
//   - Understand is its own first screen (the task in short), a Next button in the footer goes to the questions
//   - one footer on every screen, one row of the page's own buttons: Back, Use recommended, Next, Plan, Auto (no page marks, owner 18 Dec)
//   - on a phone (layout B, owner 18 Dec): the top bar is one line, the stage and its step, and one ⋯ menu that holds the theme and the
//     language; the questions page shows no list of questions above the question
//   - a Hebrew/English switch in the top corner that changes everything (UI text, data, rtl, the Heebo font)
//   - a task-details popup, colour themes (kept in localStorage), one floating chat that can point at a question or an option
// stagePage() gives the plan, build and result pages the same top bar, footer, themes, language switch and chat (UI text only).
// The Heebo font is a link to the font host (the one address this look uses); the plain page has no address at all.
// What the browser runs is in interview-live-script.js and interview-chat.js; the CSS is interview-live.css; the Hebrew UI text is
// interview-he.json (ui: the look's own strings, exact + patterns: the plain page's strings, swapped in the browser).
const fs = require('fs');
const path = require('path');
const { esc } = require('./index.js');
const { translateRuntime, liveRuntime } = require('./interview-live-script.js');
const { chat } = require('./interview-chat.js');
const HE = require('./interview-he.json');

const CSS = fs.readFileSync(path.join(__dirname, 'interview-live.css'), 'utf8');
const FONT_LINK = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
  + '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;600;700&display=swap">';

// the look's own strings, English (the Hebrew ones are HE.ui; same keys)
const UI_EN = {
  about: 'About the task', details: 'Task details', close: 'Close', behaviours: 'The behaviours', decided: 'Already decided', notDoing: 'Not doing',
  understand: 'Understand', next: 'Next: questions →', back: '← Back', useRecommended: 'Use recommended', theme: 'Color theme', menu: 'Menu',
  openOne: '1 open question', openMany: '{n} open questions', decidedOne: '1 decision already made', decidedMany: '{n} decisions already made',
};

// themes: [id, page background, pane, accent, English name, Hebrew name]; the menu shows each as a small preview of the page
const THEMES = [['', '#FBFBFA', '#EEEFF6', '#4B57C8', 'Indigo', 'אינדיגו'], ['slate', '#F7F8FA', '#E9ECF1', '#334155', 'Slate', 'צפחה'],
  ['paper', '#FBF8F1', '#F1EBDD', '#1F4E79', 'Paper', 'נייר'], ['mint', '#F5FAF8', '#E2F0EB', '#0F766E', 'Mint', 'מנטה'],
  ['plum', '#FAF8FC', '#EEE8F5', '#6B4C9A', 'Plum', 'שזיף'], ['dark', '#1E2026', '#2A2D35', '#7D87F2', 'Graphite', 'גרפיט']];
const CHECK_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3 3 7-7"/></svg>';

// JSON that is safe inside <script>: no "<", no line separators
const json = (x) => JSON.stringify(x).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const text = (s) => (typeof s === 'string' && s ? s : '');

// ---- the Hebrew data: the English data with the `he` fields laid over it, question by question and option by option (by position)
const OPTION_SHAPE = ['pros', 'cons', 'gives', 'costs'];
function mergeOption(o, h) {
  if (!h) return o;
  const out = Object.assign({}, o);
  if (OPTION_SHAPE.some((k) => k in h)) OPTION_SHAPE.forEach((k) => { delete out[k]; }); // the Hebrew lines replace the English ones, whatever their shape
  return Object.assign(out, h);
}
function mergeQuestion(q, h) {
  if (!h) return q;
  const out = Object.assign({}, q, h);
  out.options = (q.options || []).map((o, j) => mergeOption(o, (h.options || [])[j]));
  return out;
}
const mergeList = (base, over) => (base || []).map((q, i) => mergeQuestion(q, (over || [])[i]));
function hebrewData(data) {
  const h = data.he || {};
  const out = Object.assign({}, data, { look: undefined, he: undefined });
  ['title', 'decided'].forEach((k) => { if (h[k]) out[k] = h[k]; });
  out.readBack = Object.assign({}, data.readBack, h.readBack);
  out.questions = mergeList(data.questions, h.questions);
  out.followUps = mergeList(data.followUps, h.followUps);
  return out;
}

// ---- the task, in short (Understand's two panes, and the popup): built from the data, in one language
const fill = (tpl, n) => tpl.replace('{n}', String(n));
function statusLine(d, ui) {
  const open = (d.questions || []).length + (d.followUps || []).length;
  const decided = (d.decided || []).length;
  return [fill(open === 1 ? ui.openOne : ui.openMany, open), decided ? fill(decided === 1 ? ui.decidedOne : ui.decidedMany, decided) : ''].filter(Boolean).join(' · ');
}
// "When X → Y" becomes the line's bold start and the rest
function splitExample(x) {
  const at = String(x).indexOf('→');
  return at > 0 ? [x.slice(0, at).trim(), x.slice(at + 1).trim()] : [x, ''];
}
function cardHtml(d, ui) {
  const rb = d.readBack || {};
  const rows = (rb.examples || []).map(splitExample).map(([b, s]) => '<li class="pt"><span class="ic" aria-hidden="true">' + CHECK_ICON + '</span><div><b>' + esc(b) + '</b>'
    + (s ? '<span>' + esc(s) + '</span>' : '') + '</div></li>').join('');
  return '<section class="ivcard" aria-label="' + esc(ui.about) + '"><p class="k">' + esc(ui.about) + '</p><p class="nm">' + esc(d.title) + '</p>'
    + (text(rb.who) ? '<h3>' + esc(rb.who) + '</h3>' : '') + '<ul class="pts">' + rows + '</ul><div class="ft"><span>' + esc(statusLine(d, ui)) + '</span></div></section>';
}
// the facts: what is decided, what is out; the behaviours when there is neither (a page with data is never blank)
function detailSections(d, ui) {
  const rb = d.readBack || {};
  const secs = [[ui.decided, d.decided], [ui.notDoing, rb.notDoing]].filter((s) => (s[1] || []).length);
  return secs.length ? secs : [[ui.behaviours, rb.examples || []]];
}
function detailsHtml(d, ui) {
  const who = text((d.readBack || {}).who);
  const hd = '<div class="hd"><div style="flex:1"><h2 id="ivdlgh">' + esc(ui.details) + '</h2>' + (who ? '<p class="who">' + esc(who) + '</p>' : '')
    + '</div><button type="button" class="x" data-close aria-label="' + esc(ui.close) + '">×</button></div>';
  const bd = '<div class="bd">' + detailSections(d, ui).map(([label, list], k) => '<p class="lab' + (k ? ' sec' : '') + '">' + esc(label) + '</p><ul class="pl">'
    + list.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>').join('') + '</div>';
  return { card: cardHtml(d, ui), hd, bd };
}

// ---- the top bar: task details, theme menu, language switch; and the popup they open. The theme menu and the switch sit in the ⋯
// menu's box (#ivmorep): on a wide screen the box is no box (display: contents) and the ⋯ button is hidden, so the bar is as before;
// on a phone the box is the menu the ⋯ button opens.
// englishOnly (the kept copy, #149): no language switch and no Hebrew theme names, so the page holds no Hebrew letter.
function topHtml(withDetails, englishOnly) {
  const themes = THEMES.map(([id, bg, pane, ac, en, he]) => '<button type="button" role="menuitemradio" data-th="' + id + '" data-en="' + esc(en) + '"' + (englishOnly ? '' : ' data-he="' + esc(he) + '"') + ' aria-checked="false">'
    + '<span class="pv" style="background:' + bg + '"><i style="background:' + pane + '"></i><b style="background:' + ac + '"></b></span><span class="tx"></span></button>').join('');
  return '<div class="ivtop">' + (withDetails ? '<button type="button" class="ivsb ivdet" id="ivdet"></button>' : '')
    + '<button type="button" class="ivmore" id="ivmore" aria-haspopup="true" aria-expanded="false" aria-controls="ivmorep">⋯</button><div class="ivmorep" id="ivmorep">'
    + '<div class="ivth" id="ivth"><button type="button" class="ivthb" id="ivthb" aria-haspopup="true" aria-expanded="false"><span class="sw"></span><span class="nm"></span></button>'
    + '<div class="ivthp" id="ivthp" role="menu" hidden>' + themes + '</div></div>'
    + (englishOnly ? '' : '<button type="button" class="ivsw" id="ivsw" role="switch" aria-label="עברית / English"><span class="l-en">EN</span><span class="tr"><span class="kn"></span></span><span class="l-he">עב</span></button>') + '</div></div>'
    + (withDetails ? '<dialog class="ivdlg" id="ivdlg" aria-labelledby="ivdlgh"><div id="ivdlgb"></div></dialog>' : '');
}

// the popup's rules, copied for the Understand screen's right pane (the same facts, the same look)
const understandCss = () => (CSS.match(/\.ivdlg [^{]*\{[^}]*\}/g) || []).map((r) => r.replace(/\.ivdlg /g, '.ivu-more ')).join('');

// the early script: the saved language and theme are on the page before it paints
const EARLY_THEME = '<script>(function(){try{var t=localStorage.getItem("iv-theme");if(t)document.documentElement.setAttribute("data-iv-theme",t);';
const LANG_KEY = 'iv-lang'; // where the switch keeps the language (the live pages only)
const EARLY = EARLY_THEME + 'if(localStorage.getItem("' + LANG_KEY + '")==="he"){document.documentElement.lang="he";document.documentElement.dir="rtl";}}catch(e){}})();</script>';
const EARLY_EN = EARLY_THEME + '}catch(e){}})();</script>'; // the kept copy: the theme only, never Hebrew
// the page's own script holds D; in Hebrew the Hebrew data (D_HE) replaces its fields before anything reads it. The "const D = {...};"
// line stays as the plain page has it: flow-mode.js and rebuild-interviews.js read the questions from that one line.
const HE_DATA_PRELUDE = (dHe) => 'const D_HE = document.documentElement.lang === "he" ? ' + json(dHe) + ' : null;\nconst D = ';
const HE_DATA_APPLY = 'if (D_HE) Object.assign(D, D_HE);\n';

const call = (fn, args) => '<script>(' + fn.toString() + ')(' + args.map(json).join(',') + ');</script>';
const replaceOnce = (page, find, put, what) => {
  if (!page.includes(find)) throw new Error('interview look: the plain page has no ' + what);
  return page.replace(find, () => put);
};

// The pieces every live page shares, whatever its stage: the early script (saved language and theme), the font and the stylesheet
// (plus `css`, the page's own extra rules), the top bar's html (`top`: theme menu, language switch) and the browser scripts that follow
// the page's own (`tail`).
function dress(page, o) {
  let out = replaceOnce(page, '<head>', '<head>' + (o.early || EARLY), '<head>');
  out = replaceOnce(out, '</head>', FONT_LINK + (o.css || '') + '<style>' + CSS + '</style></head>', '</head>');
  out = replaceOnce(out, '</ol></nav>', '</ol>' + o.top + '</nav>', 'top bar');
  return replaceOnce(out, '</body></html>', o.tail + '</body></html>', 'page end');
}

// plainPage(data, ctx) -> the plain page's html; pageData(data) -> the data its script holds
function livePage(data, ctx, plainPage, pageData) {
  const heData = hebrewData(data);
  const enData = Object.assign({}, data, { look: undefined, he: undefined });
  const ui = { en: UI_EN, he: HE.ui };
  const html = { en: detailsHtml(enData, UI_EN), he: detailsHtml(heData, HE.ui) };
  const exact = Object.assign({}, HE.exact);
  if (heData.title && heData.title !== enData.title) exact[enData.title] = heData.title;

  let page = plainPage(enData, ctx);
  page = replaceOnce(page, 'const D = ', HE_DATA_PRELUDE(pageData(heData)), 'const D');
  if (!/\nconst CERT_GOAL = [^\n]*\n/.test(page)) throw new Error('interview look: the plain page has no CERT_GOAL line');
  page = page.replace(/\nconst CERT_GOAL = [^\n]*\n/, (m) => m + HE_DATA_APPLY);
  return dress(page, {
    css: '<style>' + understandCss() + '</style>', top: topHtml(true),
    tail: call(translateRuntime, [exact, HE.patterns]) + call(liveRuntime, [Object.assign({}, ui, { html, langKey: LANG_KEY })]) + call(chat, []),
  });
}

// ---- the plan, build and result pages: the same dress around a stage page (shell() output) ----
// Their text is the page's own English; the Hebrew switch changes the UI strings (HE.stage: labels, table heads, buttons), not the data
// of the page (its titles, rules and tickets stay as written). The page has the same fixed footer as the interview: its own buttons
// (ids and listeners untouched); a page with no footer (build) gets an empty one, the same box.
const NO_FOOT = '<div class="foot"><div class="actions"></div></div>';
// opts.englishOnly: the kept copy (#149): no switch, no Hebrew strings, no translator and no chat (it needs the live page).
function stagePage(plain, stage, opts) {
  let page = plain.includes('<div class="foot">') ? plain : replaceOnce(plain, '</main>', NO_FOOT + '</main>', 'main');
  page = replaceOnce(page, '<body>', '<body class="ivs">', '<body>');
  const exact = Object.assign({}, HE.exact, HE.stage.exact);
  const patterns = HE.stage.patterns.concat(HE.patterns);
  if (opts && opts.englishOnly) return dress(page, { early: EARLY_EN, top: topHtml(false, true), tail: call(liveRuntime, [{ en: UI_EN, he: UI_EN, html: { en: {}, he: {} }, stage }]) });
  return dress(page, {
    top: topHtml(false),
    tail: call(translateRuntime, [exact, patterns]) + call(liveRuntime, [{ en: UI_EN, he: HE.ui, html: { en: {}, he: {} }, stage, langKey: LANG_KEY }]) + call(chat, [stage]),
  });
}

module.exports = { livePage, stagePage, UI_EN, hebrewData };
