'use strict';
// The live look's one floating chat: the page's script runs chat() (its SOURCE is written into the page, like interview-script.js's
// runtime). It opens large and quiet; a reference (a question, or one of its options) comes from an "Ask" button next to it.
// Claude answers through the page's own "sample" capability; "Send to the session" hands the message, with its reference, to the
// working session through the page's comment channel. Page globals: D (the data of the interview page). `stage` (plan, build, result):
// the same chat on those pages, with the page's text as its context and no question or option to point at.
/* global D */
function chat(stage) {
  var he = document.documentElement.lang === 'he';
  var T = he ? {
    title: 'צ\'אט עם Claude', open: 'צ\'אט', ask: 'שאל', about: 'על', q: 'שאלה', opt: 'אפשרות',
    ph: 'שאל או בקש משהו…', send: 'שלח', toSession: 'שלח לסשן כבקשת שינוי', sentSession: 'נשלח לסשן. Claude ישנה ויעדכן את הדף.',
    copied: 'הועתק: הדבק בצ\'אט של הסשן', empty: 'שאל על המשימה, על שאלה, או בחר "שאל" ליד שאלה או אפשרות.', thinking: 'חושב…', close: 'סגור', clear: 'הסר הפניה',
    noAsk: 'ה-Claude של הדף לא זמין כאן; שלחתי לסשן במקום.', fromChat: 'מהצ\'אט בדף'
  } : {
    title: 'Chat with Claude', open: 'Chat', ask: 'Ask', about: 'About', q: 'Question', opt: 'Option',
    ph: 'Ask or request anything…', send: 'Send', toSession: 'Send to the session as a change', sentSession: 'Sent to the session. Claude will change it and update the page.',
    copied: 'Copied: paste it in the session chat', empty: 'Ask about the task or a question, or press "Ask" next to a question or option.', thinking: 'Thinking…', close: 'Close', clear: 'Remove reference',
    noAsk: 'The page\'s Claude is not available here; sent to the session instead.', fromChat: 'From the page chat'
  };
  if (stage) T.empty = he ? 'שאל על הדף, או בקש שינוי.' : 'Ask about this page, or request a change.';
  var data = typeof D !== 'undefined' ? D : null;
  var Q = data && data.q ? data.q : [];
  var ref = null;
  var msgs = [];
  var busy = false;

  var ICON_CHAT = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7l-3 2.5V11.5a2 2 0 0 1-1.5-2z"/></svg>';
  var ICON_SEND = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8l11-5.5-4 11-2-4.5z"/><path d="M7.5 9l6-6.5"/></svg>';

  var panel = document.createElement('section');
  panel.className = 'ivc';
  panel.hidden = true;
  panel.setAttribute('aria-label', T.title);
  panel.innerHTML = '<div class="ivc-hd"><span>' + T.title + '</span><button type="button" class="ivc-x" aria-label="' + T.close + '">×</button></div>'
    + '<div class="ivc-log" role="log" aria-live="polite"></div>'
    + '<div class="ivc-ref" hidden><span class="ivc-reftx"></span><button type="button" class="ivc-refx" aria-label="' + T.clear + '">×</button></div>'
    + '<div class="ivc-in"><textarea rows="1" aria-label="' + T.ph + '" placeholder="' + T.ph + '"></textarea><button type="button" class="ivc-send" aria-label="' + T.send + '">' + ICON_SEND + '</button></div>'
    + '<div class="ivc-ft"><button type="button" class="ivc-sess"></button><span class="ivc-st" role="status"></span></div>';
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ivchatbtn';
  btn.innerHTML = ICON_CHAT;
  btn.appendChild(document.createTextNode(T.open));
  document.body.appendChild(panel);
  document.body.appendChild(btn);
  var log = panel.querySelector('.ivc-log'), ta = panel.querySelector('textarea'), refBox = panel.querySelector('.ivc-ref'), refTx = panel.querySelector('.ivc-reftx'), st = panel.querySelector('.ivc-st');
  panel.querySelector('.ivc-sess').textContent = T.toSession;

  // both sit just above the page's one footer
  var foot = document.querySelector('.foot');
  var lift = function () { var h = foot ? foot.getBoundingClientRect().height : 0; panel.style.bottom = btn.style.bottom = (h + 14) + 'px'; };
  lift();
  addEventListener('resize', lift);
  var open = function () { panel.hidden = false; btn.hidden = true; ta.focus(); };
  var close = function () { panel.hidden = true; btn.hidden = false; btn.focus(); };
  btn.addEventListener('click', open);
  panel.querySelector('.ivc-x').addEventListener('click', close);
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

  var refLabel = function (r) {
    if (!r) return '';
    var q = Q[r.q];
    if (!q) return '';
    var s = T.q + ' ' + (r.q + 1) + ' · ' + (q.short || q.title || '');
    if (r.o != null && q.opts && q.opts[r.o]) s += ' → ' + T.opt + ': ' + (q.opts[r.o].t || q.opts[r.o].title || '');
    return s;
  };
  var setRef = function (r) { ref = r; refBox.hidden = !r; refTx.textContent = r ? T.about + ': ' + refLabel(r) : ''; };
  panel.querySelector('.ivc-refx').addEventListener('click', function () { setRef(null); ta.focus(); });

  var render = function () {
    log.textContent = '';
    if (!msgs.length) { var e = document.createElement('p'); e.className = 'ivc-empty'; e.textContent = T.empty; log.appendChild(e); return; }
    msgs.forEach(function (m) {
      var d = document.createElement('div');
      d.className = 'ivc-m ' + (m.who === 'you' ? 'you' : 'cl');
      if (m.ref) { var r = document.createElement('span'); r.className = 'ivc-mref'; r.textContent = m.ref; d.appendChild(r); }
      var p = document.createElement('p');
      p.textContent = m.text;
      d.appendChild(p);
      log.appendChild(d);
    });
    log.scrollTop = log.scrollHeight;
  };
  render();

  // The context the page's Claude gets: the task, every question with its options, and the reference.
  var context = function () {
    if (stage) { // the plan, build and result pages: the page's own text is the context
      var body = document.querySelector('.inner');
      return 'You answer the owner inside the ' + stage + ' page of the task "' + document.title + '". Answer in ' + (he ? 'Hebrew' : 'English') + ', short and plain.\nThe page says:\n'
        + (body ? body.innerText : '').slice(0, 9000);
    }
    var lines = ['You answer the owner inside the interview page of the task "' + (data ? data.title : '') + '". Answer in ' + (he ? 'Hebrew' : 'English') + ', short and plain.'];
    if (data && data.who) lines.push('Who it is for: ' + data.who);
    Q.forEach(function (q, k) {
      lines.push('Question ' + (k + 1) + ': ' + (q.title || '') + (q.hint ? ' (' + q.hint + ')' : ''));
      (q.opts || []).forEach(function (o, j) { lines.push('  Option ' + (j + 1) + ': ' + (o.t || '') + (o.d ? ' - ' + o.d : '')); });
    });
    return lines.join('\n');
  };
  var toSession = async function (text, r) {
    var msg = T.fromChat + (r ? ' · ' + refLabel(r) : '') + '\n\n' + text;
    try { var c = window.claude && window.claude.use ? await window.claude.use('comments') : null; if (c && (await c.canSendToClaude()) === 'available') { await c.sendToClaude({ anchor: await c.anchorFor(panel.querySelector('.ivc-sess')), text: msg }); return T.sentSession; } } catch (e) { /* fall back to the clipboard */ }
    try { await navigator.clipboard.writeText(msg); return T.copied; } catch (e) { return msg; }
  };
  var ask = async function () {
    var text = ta.value.trim();
    if (!text || busy) return;
    var r = ref;
    msgs.push({ who: 'you', text: text, ref: r ? refLabel(r) : '' });
    ta.value = '';
    render();
    var sample = null;
    try { sample = window.claude && window.claude.use ? await window.claude.use('sample') : null; } catch (e) { sample = null; }
    if (!sample) { st.textContent = T.noAsk + ' ' + (await toSession(text, r)); return; }
    busy = true;
    var ans = { who: 'cl', text: T.thinking };
    msgs.push(ans);
    render();
    var convo = [{ role: 'user', content: context() + '\n\nThe owner asks' + (r ? ' about ' + refLabel(r) : ' in general') + ':\n' + text }];
    try { var res = await sample(convo, { onText: function (u) { ans.text = u.text; render(); } }); ans.text = (res && res.text) || ans.text; }
    catch (e) { ans.text = T.noAsk; st.textContent = await toSession(text, r); }
    busy = false;
    render();
  };
  panel.querySelector('.ivc-send').addEventListener('click', ask);
  ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } });
  var grow = function () { ta.style.height = '24px'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; };
  ta.addEventListener('input', grow);
  panel.querySelector('.ivc-sess').addEventListener('click', async function () {
    var text = ta.value.trim() || (msgs.length ? msgs[msgs.length - 1].text : '');
    if (!text) { ta.focus(); return; }
    st.textContent = await toSession(text, ref);
  });

  // "Ask" next to the question title and next to every option: opens the chat with that reference. Redrawn with the question.
  // The question on screen: the one whose title the page shows (the stepper order is not the data order).
  var current = function () {
    var t = document.getElementById('qtitle');
    if (!t) return -1;
    var s = Array.prototype.filter.call(t.childNodes, function (n) { return n.nodeType === 3; }).map(function (n) { return n.nodeValue; }).join('').trim();
    for (var k = 0; k < Q.length; k++) if (s && (Q[k].title || '').trim() === s) return k;
    return -1;
  };
  // A small "Ask" control. The options are buttons themselves, so it is a span with the button role (no button inside a button).
  var askBtn = function (r) {
    var b = document.createElement('span');
    b.className = 'ivc-ask';
    b.setAttribute('role', 'button');
    b.tabIndex = 0;
    b.innerHTML = ICON_CHAT;
    b.appendChild(document.createTextNode(T.ask));
    b.setAttribute('aria-label', T.ask + ': ' + refLabel(r));
    var go = function (e) { e.preventDefault(); e.stopPropagation(); setRef(r); open(); };
    b.addEventListener('click', go);
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') go(e); });
    return b;
  };
  var decorate = function () {
    var k = current();
    if (k < 0 || !Q[k]) return;
    var title = document.getElementById('qtitle');
    if (title && !title.querySelector('.ivc-ask')) title.appendChild(askBtn({ q: k, o: null }));
    document.querySelectorAll('#opts .opt[data-k]').forEach(function (o) {
      if (o.querySelector('.ivc-ask')) return;
      var j = Number(o.getAttribute('data-k'));
      if (!Number.isInteger(j)) return;
      var host = o.querySelector('.t') || o;
      host.appendChild(askBtn({ q: k, o: j }));
    });
  };
  decorate();
  var opts = document.getElementById('opts'), qt = document.getElementById('qtitle');
  var mo = new MutationObserver(function () { mo.disconnect(); decorate(); if (opts) mo.observe(opts, { childList: true }); if (qt) mo.observe(qt, { childList: true }); });
  if (opts) mo.observe(opts, { childList: true });
  if (qt) mo.observe(qt, { childList: true });
}

module.exports = { chat };
