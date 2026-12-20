'use strict';
// The interview page's own script (the shared one, parts/page.js, handles stage links, Esc and Enter-sends in the chat box).
// runtime() is never called here: parts/interview.js writes its SOURCE into the page after these names (all page globals):
//   D (the data of this page), CERT_GOAL, MAX_EXTRA, GROUPS, GROUP_COLOR, IC_*, the functions of interview-view.js,
//   followUpState and followUpPrompt (parts/interview.js).
// What it keeps from the approved sample: answers saved in the page database (answers/main {ans, submitted}), one thread per
// question (threads/q<k>, qc for the check screen), follow-ups in the collection "extra", Claude answering through the
// "sample" capability, and the answer text copied by Plan or Auto mode (answers/main also gets mode "plan" or "auto"). Owner-facing copy is
// unchanged.
/* global D, CERT_GOAL, MAX_EXTRA, GROUPS, IC_X, escHtml, showOrder, answerLabel, stepperHtml, optionsHtml, questionLabel, followUpState, followUpPrompt */
function runtime() {
  const TITLE = D.title;
  const Q = D.q;
  let N = Q.length;
  const ans = Array(N).fill(null);
  const TH = { c: [] };
  for (let k = 0; k < N; k++) TH[k] = [];
  const tk = (k) => (k >= N ? "c" : k);
  const LS = "iv:" + TITLE;
  const $ = (id) => document.getElementById(id);
  const E = escHtml;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) { /* no storage in this window */ }
  let sure = typeof D.sure === "number" ? D.sure : null;
  if (saved && typeof saved.sure === "number") sure = Math.max(sure === null ? 0 : sure, saved.sure);
  let followCount = Q.filter((q) => q.extra).length;
  let i = showOrder(Q)[0];
  let returnTo = null;
  const drafts = (saved && saved.drafts) || {};
  let savedAns = saved && Array.isArray(saved.ans) ? saved.ans : [];
  let DB = null, ASK = null, loadedAns = false;
  const lab = (k) => answerLabel(Q[k], ans[k]);
  const now = () => new Date().toTimeString().slice(0, 5);

  function applyAns(a) {
    a.forEach((v, k) => { if (k < N && ((Number.isInteger(v) && v >= 0 && v < Q[k].opts.length) || (typeof v === "string" && v.trim()))) ans[k] = v; });
  }
  function remember() {
    try { localStorage.setItem(LS, JSON.stringify({ i, ans, drafts, n: N, sure })); } catch (e) { /* no storage */ }
  }
  const firstOpen = () => { const o = showOrder(Q); for (let p = 0; p < o.length; p++) if (ans[o[p]] === null) return o[p]; return N; };
  const nextOpen = (from) => { const o = showOrder(Q), p = o.indexOf(from); for (let n = 1; n <= o.length; n++) { const k = o[(p + n) % o.length]; if (ans[k] === null) return k; } return N; };

  const buildLines = () => D.examples.concat(Q.map((q, k) => (typeof ans[k] === "number" ? q.short + " → " + lab(k) : null)).filter(Boolean));
  const allLines = () => buildLines().concat(Q.map((q, k) => (typeof ans[k] === "string" ? q.short + ": " + ans[k] : null)).filter(Boolean));

  const showCert = () => { $("cert").textContent = followUpState({ sure, count: followCount }).line; };
  function renderSteps() {
    const ord = showOrder(Q);
    $("steps").innerHTML = stepperHtml(Q, ord, ans, i, TH, Date.now());
    $("qnum").firstChild.nodeValue = i >= N ? "" : questionLabel(Q, ord, i);
    showCert();
    const open = ans.filter((a) => a === null).length;
    $("more").hidden = !(i >= N && open);
    if (i >= N && open) $("moretxt").textContent = open + (open === 1 ? " more question" : " more questions");
  }
  function render(focus) {
    const checking = i >= N;
    setTimeout(renderThread);
    $("ask-view").hidden = checking;
    $("check-view").hidden = !checking;
    $("unsure").hidden = checking;
    $("plan").hidden = !checking;
    $("auto").hidden = !checking;
    $("back").disabled = !checking && showOrder(Q).indexOf(i) === 0;
    renderSteps();
    remember();
    if (checking) {
      $("build").innerHTML = allLines().map((l) => "<li>" + E(l) + "</li>").join("");
      $("notdoing").innerHTML = D.notDoing.map((l) => "<li>" + IC_X + "<span>" + E(l) + "</span></li>").join("");
      $("copied").textContent = "";
      if (focus) $("plan").focus();
      return;
    }
    const q = Q[i];
    $("qtitle").textContent = q.title;
    $("qhint").textContent = q.hint || "";
    $("qhint").hidden = !q.hint;
    $("opts").innerHTML = optionsHtml(q, ans[i], typeof ans[i] === "string" ? ans[i] : (drafts["o" + i] || ""));
    $("unsure").disabled = !q.opts.some((o) => o.rec);
    if (document.activeElement !== $("wtext")) $("wtext").value = drafts["w" + tk(i)] || "";
    if (focus) { const b = $("opts").querySelector(".opt"); if (b) b.focus({ preventScroll: true }); }
  }
  const msgs = (list) => list.map((m) => '<div class="msg ' + (m.who === "You" ? "you" : "cl") + '"><span class="who">' + m.who + "<time>" + E(m.t) + "</time></span><p>"
    + m.text.split(/\n+(?=- )/).map((x) => '<span class="it">' + E(x) + "</span>").join("") + "</p></div>").join("");
  function renderThread() {
    const th = TH[tk(i)] || [];
    if (i < N) $("thread").innerHTML = msgs(th);
    else {
      const ord = showOrder(Q);
      $("thread").innerHTML = ord.concat(["c"]).map((q) => { const t = TH[q] || []; return t.length ? '<div class="tgroup"><span class="tq">' + (q !== "c" ? (ord.indexOf(q) + 1) + " · " + E(Q[q].short) : "Check") + "</span>" + msgs(t) + "</div>" : ""; }).join("");
    }
    $("wwait").hidden = !(th.length && th[th.length - 1].who === "You");
  }

  $("wtext").addEventListener("input", (e) => { const t = e.target; t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 76) + "px"; drafts["w" + tk(i)] = t.value; remember(); });
  $("opts").addEventListener("input", (e) => { if (e.target.id === "own") { drafts["o" + i] = e.target.value; remember(); } });

  const CTX = 'You answer the owner inside the interview page of the task "' + TITLE + '". Very short: at most 40 words, 2-4 dash lines, plain words, answer in the owner\'s language.'
    + (D.who ? "\nWho it is for: " + D.who : "");
  const qLabel = (k) => (k !== "c" ? "Question " + (showOrder(Q).indexOf(k) + 1) + ": " + Q[k].title + " Options: " + Q[k].opts.map((o) => o.t).join(" / ") : "The check screen: " + allLines().join("; "));
  function saveThread(k) { if (DB) DB.doc("threads/q" + k).set({ msgs: TH[k] }).catch(() => {}); }
  async function answer(k) {
    if (!ASK) { renderSteps(); renderThread(); return; }
    const prompt = CTX + "\n\nThe owner is on: " + qLabel(k) + "\nConversation so far:\n" + TH[k].map((m) => m.who + ": " + m.text).join("\n") + "\n\nWrite Claude's next reply only.";
    try {
      const r = await ASK(prompt, { cache: false });
      TH[k].push({ who: "Claude", text: r.text.trim(), t: now() });
      saveThread(k);
    } catch (e) { /* stays pending; Claude answers from the session */ }
    renderSteps();
    renderThread();
  }
  $("wsend").addEventListener("click", () => {
    const v = $("wtext").value.trim();
    if (!v) { $("wtext").focus(); return; }
    const k = tk(i);
    TH[k].push({ who: "You", text: v, t: now() });
    $("wtext").value = "";
    $("wtext").style.height = "";
    drafts["w" + k] = "";
    remember();
    renderSteps();
    renderThread();
    saveThread(k);
    answer(k);
    followUp(k);
  });

  /* follow-up questions: added while the owner keeps answering, never a new round; each joins the end of its group */
  const seenExtra = new Set();
  function addExtra(id, x) {
    if (seenExtra.has(id) || !x || typeof x.title !== "string" || !Array.isArray(x.opts) || x.opts.length < 2) return false;
    const opts = x.opts.slice(0, 4).filter((o) => o && typeof o.t === "string").map((o) => ({ t: o.t, d: String(o.d || ""), rec: !!o.rec }));
    if (opts.length < 2) return false;
    seenExtra.add(id);
    const wasCheck = i >= N;
    Q.push({ sec: GROUPS.indexOf(x.sec) >= 0 ? x.sec : GROUPS[0], title: x.title, hint: String(x.hint || ""), short: String(x.short || x.title).slice(0, 40), opts, extra: true, addedAt: loadedAns ? Date.now() : 0 });
    ans.push(null);
    TH[N] = TH[N] || [];
    N++;
    followCount++;
    if (wasCheck) i = N;
    return true;
  }
  function takeExtras(docs) {
    const list = docs.map((d) => ({ id: d.id, x: d.data() })).sort((a, b) => (a.x.order || 0) - (b.x.order || 0) || (a.id < b.id ? -1 : 1));
    let added = false;
    list.forEach((e) => { if (addExtra(e.id, e.x)) added = true; });
    if (added) { applyAns(savedAns); renderSteps(); if (i >= N) render(false); remember(); }
  }
  /* Claude keeps asking until it is sure enough to plan (CERT_GOAL %), or MAX_EXTRA follow-ups: the rule is followUpState */
  async function followUp(k) {
    if (!ASK || !DB || !followUpState({ sure, count: followCount }).canAdd) return null;
    const said = k === "c" ? (TH.c[TH.c.length - 1] || {}).text || "" : typeof ans[k] === "string" ? ans[k] : TH[k] && TH[k].length ? TH[k][TH[k].length - 1].text : lab(k);
    const prompt = CTX + "\n\n" + followUpPrompt({ task: TITLE, asked: Q.map((q) => q.title), on: k === "c" ? "the check screen" : Q[k].title, said });
    try {
      const r = await ASK.json(prompt, { cache: false });
      const n = r ? parseFloat(r.sure) : NaN;
      if (isFinite(n)) { sure = n; remember(); showCert(); }
      if (r && r.q && r.q.title && followUpState({ sure, count: followCount }).canAdd) {
        const doc = Object.assign({}, r.q, { order: Date.now(), by: "page" });
        const ref = await DB.collection("extra").add(doc);
        const before = N;
        takeExtras([{ id: ref.id, data: () => doc }]);
        if (N > before) return N - 1;
      }
    } catch (e) { /* no follow-up this time */ }
    return null;
  }
  (async () => {
    try { ASK = window.claude && window.claude.use ? await window.claude.use("sample") : null; } catch (e) { /* no sample capability */ }
    try {
      DB = window.claude && window.claude.use ? await window.claude.use("db") : null;
      if (!DB) return;
      DB.collection("extra").onSnapshot((snap) => takeExtras(snap.docs), () => {});
      setInterval(() => { DB.collection("extra").get().then((snap) => takeExtras(snap.docs)).catch(() => {}); }, 5000);
      DB.doc("answers/main").onSnapshot((d) => {
        const a = d.exists && d.data().ans;
        if (!Array.isArray(a)) { loadedAns = true; return; }
        savedAns = a;
        applyAns(a);
        if (!loadedAns) { loadedAns = true; if (!saved) { i = firstOpen(); render(false); return; } }
        renderSteps();
        remember();
      }, () => {});
      DB.collection("threads").onSnapshot((snap) => {
        snap.docs.forEach((d) => {
          const id = d.id.slice(1), k = id === "c" ? "c" : +id, m = d.data().msgs;
          if ((k === "c" || (k >= 0 && Number.isInteger(k))) && Array.isArray(m) && m.length >= (TH[k] || []).length) TH[k] = m.map((x) => ({ who: x.who === "Claude" ? "Claude" : "You", text: String(x.text || ""), t: String(x.t || "") }));
        });
        renderSteps();
        renderThread();
      }, () => {});
    } catch (e) { /* the page works without its database */ }
  })();

  function choose(k) {
    const from = i;
    loadedAns = true;
    ans[i] = k;
    savedAns = ans.slice();
    delete drafts["o" + i];
    render(false);
    if (DB) DB.doc("answers/main").set({ ans: ans.slice() }).catch(() => {});
    followUp(from);
    setTimeout(() => { i = returnTo !== null && returnTo < N && ans[returnTo] === null ? returnTo : nextOpen(from); returnTo = null; render(true); }, 160);
  }
  $("opts").addEventListener("click", (e) => {
    if (e.target.closest("#ownok")) { const v = $("own").value.trim(); if (v) choose(v); else $("own").focus(); return; }
    const b = e.target.closest(".opt[data-k]");
    if (b) choose(+b.dataset.k);
  });
  $("opts").addEventListener("keydown", (e) => { if (e.target.id === "own" && e.key === "Enter") { const v = e.target.value.trim(); if (v) choose(v); } });
  $("unsure").addEventListener("click", () => { const r = Q[i].opts.findIndex((o) => o.rec); if (r >= 0) choose(r); });
  $("back").addEventListener("click", () => {
    const o = showOrder(Q), p = i >= N ? o.length : o.indexOf(i);
    if (p > 0) { i = o[p - 1]; returnTo = null; render(true); }
  });
  $("steps").addEventListener("click", (e) => {
    const b = e.target.closest("[data-q]");
    if (!b) return;
    returnTo = null;
    i = +b.dataset.q;
    render(true);
  });
  $("morego").addEventListener("click", () => { i = firstOpen(); render(true); });
  const AUTO_LINE = "Mode: auto"; // the one signal the flow reads: answers/main mode, and this last line of the sent or copied text
  const PLAN_LINE = "Mode: plan"; // the same line for Plan: exactly one Mode line, always last
  const NO_ANSWER = "NOT ANSWERED"; // an unanswered question in the text (flow-turn reads it as still open)
  // The publisher declares the artifact's capabilities (db and comments: {}); the page only asks for them here, after render.
  let COMMENTS = null;
  (async () => { try { COMMENTS = window.claude && window.claude.use ? await window.claude.use("comments") : null; } catch (e) { /* no comments capability: Plan and Auto copy */ } })();
  const MAX_SEND = 4096; // bytes of UTF-8 one send to Claude may carry
  const bytes = (t) => encodeURIComponent(t).replace(/%[0-9A-F]{2}/g, "x").length;
  function send(mode) {
    const ord = showOrder(Q);
    const threads = ord.concat(["c"]).map((q) => { const t = TH[q] || []; return t.length ? ["", (q !== "c" ? "Q" + (ord.indexOf(q) + 1) : "Check") + " thread:"].concat(t.map((m) => m.who + " " + m.t + ": " + m.text)) : []; }).filter((t) => t.length);
    const stamp = ((document.querySelector && document.querySelector('meta[name="flow-page"]')) || {}).content; // the page shown now (build-page.js); right before the Mode line
    const build = (th) => [TITLE, ""].concat(ord.map((k, p) => (p + 1) + ". " + Q[k].title + " " + (lab(k) || NO_ANSWER)), ["", "What changes:"], allLines().map((l) => "- " + l), th.reduce((x, y) => x.concat(y), []), stamp ? ["Page: " + stamp] : [], [mode === "auto" ? AUTO_LINE : PLAN_LINE]).join("\n");
    const fit = threads.slice(); // over the limit: the threads go first (last first); the answers and the mode line stay
    while (bytes(build(fit)) > MAX_SEND && fit.length) fit.pop();
    if (DB) DB.doc("answers/main").set({ ans: ans.slice(), submitted: new Date().toISOString(), mode }).catch(() => {});
    const status = (m) => { $("copied").textContent = m; };
    const copy = () => {
      const text = build(threads), box = $("copybox");
      const done = () => { if (box) box.hidden = true; status("Copied \u2014 paste it in the chat"); };
      const failed = () => { status("Could not copy \u2014 select the text and copy it"); if (box) { box.value = text; box.hidden = false; box.focus(); if (box.select) box.select(); } };
      if (navigator.clipboard && navigator.clipboard.writeText) { try { navigator.clipboard.writeText(text).then(done, failed); } catch (e) { failed(); } } else failed();
    };
    (async () => {
      try {
        const c = COMMENTS;
        if (!c || (await c.canSendToClaude()) !== "available") return copy();
        await c.sendToClaude({ anchor: await c.anchorFor($(mode)), text: build(fit) });
        status("Sent to Claude");
      } catch (e) { copy(); } // consent_required, forbidden, claude_unavailable, thread_limit, rate_limited ...
    })();
  }
  $("plan").addEventListener("click", () => send("plan"));
  $("auto").addEventListener("click", () => send("auto"));

  if (saved) { applyAns(savedAns); if (Number.isInteger(saved.i) && saved.i >= 0 && saved.i <= N) i = saved.i; }
  render(false);
}

module.exports = { runtime };
