'use strict';
// The live look's browser code. Like interview-script.js, these functions are never called here: parts/interview-live.js writes their
// SOURCE into the page and calls them there.
//   translateRuntime(X, PS): in Hebrew, swaps every English text of the page (exact strings X, then patterns PS), also after each redraw,
//                            and mirrors the stylesheet's left/right rules.
//   liveRuntime(C): the page marks as buttons, the theme menu, the task-details popup, the Understand screen with its Next button,
//                   the one footer, the language switch, and the Back / Use recommended pair that lives in the footer.
// C = { en: ui strings, he: ui strings, html: { en: {card, hd, bd}, he: {card, hd, bd} }, stage? }; the page's own ids are used as they
// are. `stage` (plan, build, result) runs only the marks, the theme menu and the language switch: those pages have no Understand screen.

function translateRuntime(X, PS) {
  if (document.documentElement.lang !== 'he') return;
  var P = PS.map(function (p) { return [new RegExp(p[0]), p[1]]; });
  function translated(s) {
    var k = s.trim();
    if (!k || !/[A-Za-z]/.test(k)) return null;
    if (Object.prototype.hasOwnProperty.call(X, k)) return s.replace(k, function () { return X[k]; });
    for (var i = 0; i < P.length; i++) {
      if (P[i][0].test(k)) return s.replace(k, function () { return k.replace(P[i][0], P[i][1]); });
    }
    return null;
  }
  function setText(node) {
    var v = translated(node.nodeValue);
    if (v !== null && v !== node.nodeValue) node.nodeValue = v;
  }
  function run(root) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var el = n.parentElement;
      if (el && !el.closest('script,style,code')) setText(n);
    }
    (root.querySelectorAll ? root : document).querySelectorAll('[placeholder],[aria-label],[title]').forEach(function (e) {
      ['placeholder', 'aria-label', 'title'].forEach(function (a) {
        var o = e.getAttribute(a);
        var v = o ? translated(o) : null;
        if (v !== null && v !== o) e.setAttribute(a, v);
      });
    });
  }
  // the page's own left/right rules, mirrored (property names and values only: the font data has no "-" or ":")
  function mirror() {
    var other = function (m) { return m === 'left' ? 'right' : 'left'; };
    document.querySelectorAll('style').forEach(function (s) {
      var c = s.textContent;
      var n = c.replace(/\b(border|padding|margin)-(left|right)\b/g, function (a, p, q) { return p + '-' + other(q); })
        .replace(/([;{\s])(left|right):/g, function (a, p, q) { return p + other(q) + ':'; })
        .replace(/:(left|right)([;}\s!])/g, function (a, q, p) { return ':' + other(q) + p; });
      if (n !== c) s.textContent = n;
    });
  }
  run(document.body);
  var d = translated(document.title);
  if (d) document.title = d;
  mirror();
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      if (m.type === 'characterData') setText(m.target);
      else m.addedNodes.forEach(function (a) { if (a.nodeType === 3) setText(a); else if (a.nodeType === 1) run(a); });
    });
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
}

function liveRuntime(C) {
  var he = document.documentElement.lang === 'he';
  var L = he ? C.he : C.en;
  var H = he ? C.html.he : C.html.en;
  var byId = function (id) { return document.getElementById(id); };
  var foot = document.querySelector('.foot');
  var actions = document.querySelector('.foot .actions');

  // Send a text to the session as a comment on the page (the channel the Plan and Auto buttons use), else copy it
  var deliver = async function (text, anchor, status) {
    try {
      var c = window.claude && window.claude.use ? await window.claude.use('comments') : null;
      if (c && (await c.canSendToClaude()) === 'available') { await c.sendToClaude({ anchor: await c.anchorFor(anchor), text: text }); status.textContent = L.markSent; return; }
    } catch (e) { /* no comments capability: copy */ }
    try { await navigator.clipboard.writeText(text); status.textContent = L.markCopied; } catch (e) { status.textContent = text; }
  };

  // The page marks are buttons: Clear sends at once; the others open a short box for what, then send. The words of each line come from
  // the page's own mark lines (they carry the project's name).
  function markButtons() {
    var mk = byId('marks');
    if (!mk) return;
    var lines = {};
    mk.querySelectorAll('[data-page-mark]').forEach(function (li) { lines[li.getAttribute('data-page-mark')] = li.querySelector('code').textContent.trim(); });
    Array.prototype.forEach.call(mk.querySelectorAll('p,ul'), function (n) { n.hidden = true; n.style.display = 'none'; });
    var row = document.createElement('div');
    row.className = 'ivmk';
    var box = document.createElement('div');
    box.className = 'ivmkbox';
    box.hidden = true;
    var input = document.createElement('input');
    input.type = 'text';
    input.placeholder = L.markPlaceholder;
    input.setAttribute('aria-label', L.markPlaceholder);
    var go = document.createElement('button');
    go.type = 'button';
    go.className = 'ivmkgo';
    go.textContent = L.markSend;
    box.appendChild(input);
    box.appendChild(go);
    var status = document.createElement('p');
    status.className = 'ivmkst';
    status.setAttribute('role', 'status');
    status.textContent = L.markHint;
    var cur = null;
    [['clear', L.markClear], ['long', L.markLong], ['unclear', L.markUnclear], ['missing', L.markMissing]].forEach(function (m) {
      var bt = document.createElement('button');
      bt.type = 'button';
      bt.className = 'ivmkb';
      bt.textContent = m[1];
      bt.setAttribute('aria-pressed', 'false');
      bt.addEventListener('click', function () {
        row.querySelectorAll('.ivmkb').forEach(function (x) { x.setAttribute('aria-pressed', String(x === bt)); });
        cur = m;
        if (m[0] === 'clear') { box.hidden = true; deliver(lines.clear, bt, status); } else { box.hidden = false; input.value = ''; input.focus(); }
      });
      row.appendChild(bt);
    });
    go.addEventListener('click', function () { if (cur) deliver(lines[cur[0]] + ' ' + (input.value.trim() || cur[1]), go, status); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
    mk.appendChild(row);
    mk.appendChild(box);
    mk.appendChild(status);
    // into the footer, before the buttons
    if (foot && actions) { foot.insertBefore(mk, actions); mk.classList.add('ivinfoot'); var b = mk.querySelector('b'); if (b) b.textContent = mk.getAttribute('data-page') === 'result' ? L.markFirst : L.howWas; }
  }

  // The theme menu: one button with the current theme, a small menu of named previews; the choice is kept (localStorage may be absent)
  function themeMenu() {
    var thb = byId('ivthb'), thp = byId('ivthp');
    if (!thb || !thp) return;
    var items = thp.querySelectorAll('button');
    var nameOf = function (x) { return x.getAttribute(he ? 'data-he' : 'data-en'); };
    var close = function () { thp.hidden = true; thb.setAttribute('aria-expanded', 'false'); };
    var mark = function () {
      var cur = document.documentElement.getAttribute('data-iv-theme') || '';
      items.forEach(function (x) {
        var on = x.getAttribute('data-th') === cur;
        x.setAttribute('aria-checked', String(on));
        if (on) { thb.querySelector('.nm').textContent = nameOf(x); thb.querySelector('.sw').style.background = x.querySelector('b').style.background; }
      });
    };
    items.forEach(function (x) {
      x.querySelector('.tx').textContent = nameOf(x);
      x.addEventListener('click', function () {
        var v = x.getAttribute('data-th');
        if (v) document.documentElement.setAttribute('data-iv-theme', v);
        else document.documentElement.removeAttribute('data-iv-theme');
        try { localStorage.setItem('iv-theme', v); } catch (e) { /* not kept */ }
        mark();
        close();
      });
    });
    thb.setAttribute('aria-label', L.theme);
    thb.addEventListener('click', function (e) { e.stopPropagation(); thp.hidden = !thp.hidden; thb.setAttribute('aria-expanded', String(!thp.hidden)); });
    document.addEventListener('click', function (e) { if (!thp.hidden && !thp.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !thp.hidden) { close(); thb.focus(); } });
    mark();
  }

  // The task details as a popup: opened from the top bar. The dialog has the dialog role only while open (the page's Esc rule reads it).
  function detailsPopup() {
    var dlg = byId('ivdlg'), btn = byId('ivdet');
    if (!dlg || !btn) return;
    byId('ivdlgb').innerHTML = H.hd + H.bd;
    btn.textContent = L.details;
    btn.addEventListener('click', function () { dlg.setAttribute('role', 'dialog'); dlg.showModal(); });
    dlg.addEventListener('close', function () { dlg.removeAttribute('role'); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  }

  // Understand is its own first screen between the top bar and the footer; its Next button lives in the footer. Back on the first
  // question comes back to it.
  function understandScreen() {
    var nav = document.querySelector('.topnav');
    var u = document.createElement('div');
    u.className = 'ivu';
    u.setAttribute('role', 'region');
    u.setAttribute('aria-label', L.understand);
    u.innerHTML = '<div class="ivu-in">' + H.card + '<div class="ivu-more">' + H.bd + '</div></div>';
    document.body.appendChild(u);
    var place = function () {
      u.style.top = (nav ? nav.getBoundingClientRect().bottom : 0) + 'px';
      u.style.bottom = (foot ? foot.getBoundingClientRect().height : 0) + 'px';
    };
    place();
    addEventListener('resize', place);
    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'btn btn-primary ivnext';
    next.textContent = L.next;
    if (actions) actions.appendChild(next);
    var show = function () { u.hidden = false; u.scrollTop = 0; document.body.classList.add('iv-u-on'); place(); };
    var hide = function () { u.hidden = true; document.body.classList.remove('iv-u-on'); try { sessionStorage.setItem('iv-u', '1'); } catch (e) { /* not kept */ } };
    next.addEventListener('click', hide);
    var seen = false;
    try { seen = sessionStorage.getItem('iv-u') === '1'; } catch (e) { /* not kept */ }
    if (seen) u.hidden = true;
    else show();
    return show;
  }

  // Section 1 lives on the Understand screen now: its header and rows leave the questions column, and the first section there starts flush
  function dropSectionOne() {
    var s1 = document.querySelector('.fsec.s1');
    if (s1) {
      var nx = s1.nextElementSibling;
      while (nx && !nx.classList.contains('fsec')) { var after = nx.nextElementSibling; nx.remove(); nx = after; }
      s1.remove();
    }
    var first = document.querySelector('.cols2 > .a .fsec');
    if (first) { first.style.borderTop = '0'; first.style.marginTop = '0'; }
  }

  function languageSwitch() {
    var sw = byId('ivsw');
    sw.setAttribute('aria-checked', String(he));
    sw.querySelector(he ? '.l-he' : '.l-en').className += ' on';
    sw.querySelector(he ? '.l-en' : '.l-he').className += ' off';
    sw.addEventListener('click', function () { try { localStorage.setItem('iv-lang', he ? 'en' : 'he'); } catch (e) { /* not kept */ } location.reload(); });
  }

  // Back and Use recommended sit in the footer on every question: they press the page's own (hidden) buttons and follow their state
  function footerPair(showUnderstand) {
    var asking = byId('ask-view'), back = byId('back'), use = byId('unsure');
    if (!asking || !back || !use || !actions) return;
    var pair = document.createElement('div');
    pair.className = 'ivq';
    var qb = document.createElement('button'), qu = document.createElement('button');
    qb.type = qu.type = 'button';
    qb.className = qu.className = 'ivsb';
    qb.textContent = L.back;
    qu.textContent = L.useRecommended;
    qb.addEventListener('click', function () { if (back.disabled) showUnderstand(); else back.click(); });
    qu.addEventListener('click', function () { use.click(); });
    pair.appendChild(qb);
    pair.appendChild(qu);
    actions.insertBefore(pair, actions.firstChild);
    var set = function (el, k, v) { if (el[k] !== v) el[k] = v; };
    var sync = function () { set(qu, 'disabled', use.disabled); set(qu, 'hidden', !!(asking.hidden || getComputedStyle(asking).display === 'none')); };
    var mo = new MutationObserver(sync);
    [back, use, asking].forEach(function (n) { mo.observe(n, { attributes: true }); });
    document.addEventListener('click', function () { setTimeout(sync, 0); });
    sync();
  }

  markButtons();
  themeMenu();
  languageSwitch();
  if (C.stage) return; // the plan, build and result pages: the top bar, the marks in the footer, the themes and the language are all they take
  detailsPopup();
  var showUnderstand = understandScreen();
  dropSectionOne();
  footerPair(showUnderstand);
}

module.exports = { translateRuntime, liveRuntime };
