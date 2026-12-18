'use strict';
// The interview page's database, served by serve.js (issue 102): install(win, cfg) gives the page window.claude.use("db") with the
// calls its script makes (doc set/onSnapshot, collection onSnapshot/get/add), sent to the local server over HTTP; snapshots poll.
// serve.js puts adapterScript(cfg) in the page as an inline script before the page's own. cfg = { token, print, title, poll }.
// install() runs in the browser from its source text: it uses only what it is given and the browser's own globals.
function install(win, cfg) {
  const FAILS = 3; // polls failed in a row before the page says the server stopped
  const api = (route) => '/api/' + route + '?t=' + encodeURIComponent(cfg.token);
  const listeners = [];
  let pending = null, fails = 0, banner = null, polling = false;

  function forgetStaleAnswers() { // the questions changed since the page last ran: its saved state (remember()) is stale
    try {
      const key = 'iv-print:' + cfg.title;
      if (win.localStorage.getItem(key) !== cfg.print) win.localStorage.removeItem('iv:' + cfg.title);
      win.localStorage.setItem(key, cfg.print);
    } catch (e) { /* no storage in this window */ }
  }
  function showStopped(on) {
    if (!banner && on) {
      banner = win.document.createElement('div');
      banner.textContent = 'The local server stopped: answers are no longer saved. Start it again and reload the page.';
      banner.setAttribute('role', 'alert');
      banner.style.cssText = 'position:fixed;top:0;left:0;right:0;padding:8px;text-align:center;background:#b42318;color:#fff;z-index:9';
      win.document.body.appendChild(banner);
    }
    if (banner) banner.hidden = !on;
  }
  async function call(route, body) {
    const opts = body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
    const r = await win.fetch(api(route), opts);
    if (!r.ok) throw new Error('local server: ' + r.status);
    return r.json();
  }
  function docSnap(state, path) {
    const [col, id] = path.split('/');
    const d = col === 'answers' ? (id === 'main' ? state.answers : null) : (state[col] || []).find((x) => x.id === id);
    const data = d && (col === 'answers' ? d.exists && d.data : d.data);
    return { exists: !!data, data: () => data || undefined };
  }
  const colSnap = (state, name) => ({ docs: (state[name] || []).map((d) => ({ id: d.id, data: () => d.data })) });
  function deliver(state) { // fires a listener at its first state and then only when its part of the data changed
    listeners.forEach((l) => {
      const text = JSON.stringify(l.raw(state) || null);
      if (text === l.last) return;
      l.last = text;
      l.cb(l.snap(state));
    });
  }
  function refresh() {
    pending = pending || call('state').then((state) => { fails = 0; showStopped(false); deliver(state); return state; }, (e) => {
      if (++fails >= FAILS) showStopped(true);
      throw e;
    }).finally(() => { pending = null; });
    return pending;
  }
  function listen(snap, raw, cb) {
    listeners.push({ snap, raw, cb, last: undefined });
    if (!polling) { polling = true; win.setInterval(() => refresh().catch(() => {}), cfg.poll || 3000); }
    refresh().catch(() => {});
    return () => {};
  }
  const db = {
    doc: (path) => ({
      set: (data) => call('doc', { path, data }),
      onSnapshot: (cb) => listen((s) => docSnap(s, path), (s) => docSnap(s, path).data(), cb),
    }),
    collection: (name) => ({
      onSnapshot: (cb) => listen((s) => colSnap(s, name), (s) => s[name], cb),
      get: () => refresh().then((state) => colSnap(state, name)),
      add: (data) => call('add', { collection: name, data }),
    }),
  };
  forgetStaleAnswers();
  win.claude = { use: (name) => Promise.resolve(name === 'db' ? db : null) };
}

// the inline page script; the JSON cannot close the script tag
function adapterScript(cfg) {
  const json = JSON.stringify(cfg).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return '/* local-db.js: window.claude.use("db") answered by the local server */\n(' + install.toString() + ')(window, ' + json + ');';
}

module.exports = { install, adapterScript };
