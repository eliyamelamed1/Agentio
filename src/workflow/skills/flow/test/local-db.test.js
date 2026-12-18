'use strict';
// local-db.js: the page's database calls sent to the local server (issue 102), run against a fake browser window.
const test = require('node:test'); const assert = require('node:assert'); const vm = require('vm');
const L = require('../local-db.js');
const CFG = { token: 'tok', print: 'p1', title: 'T', poll: 1000 };
const flush = async () => { for (let n = 0; n < 10; n++) await new Promise((r) => setImmediate(r)); };
const st = (ans) => ({ answers: { exists: true, data: { ans } }, threads: [{ id: 'q0', data: { msgs: [{ who: 'You', text: 'hi', t: '10:00' }] } }], extra: [{ id: 'x1', data: { title: 'More?' } }] });

// a window with a fake fetch (answer(url, opts) gives the JSON, or throws), localStorage, document and manual timers
function fakeWin(answer, stored) {
  const calls = [], timers = [], ls = new Map(Object.entries(stored || {})), children = [];
  const win = {
    calls, timers, ls, children,
    fetch: async (url, opts) => { calls.push({ url, opts: opts || {} }); const body = answer(url, opts || {}); return { ok: true, status: 200, json: async () => body }; },
    localStorage: { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    document: { createElement: (tag) => ({ tag, textContent: '', style: {}, hidden: false, setAttribute() {} }), body: { appendChild: (n) => children.push(n) } },
    setInterval: (fn) => { timers.push(fn); return timers.length; }, clearInterval() {},
  };
  win.tick = async () => { timers.forEach((f) => f()); await flush(); };
  return win;
}
async function db(win, cfg) { L.install(win, cfg || CFG); return win.claude.use('db'); }

test('doc.set posts the path and data as JSON with the token', async () => {
  const win = fakeWin(() => ({ ok: true })); const d = await db(win);
  await d.doc('answers/main').set({ ans: [1] });
  const c = win.calls.find((x) => x.opts.method === 'POST');
  assert.match(c.url, /^\/api\/doc\?t=tok$/);
  assert.match(JSON.stringify(c.opts.headers), /application\/json/);
  assert.deepEqual(JSON.parse(c.opts.body), { path: 'answers/main', data: { ans: [1] }, print: 'p1' });
});

test('local-db: when the server refuses a save with 409, should show a "questions changed" banner and send no more saves', async () => {
  const win = fakeWin(() => st([0])); const d = await db(win);
  win.fetch = async (url, opts) => {
    win.calls.push({ url, opts: opts || {} });
    return (opts || {}).method === 'POST' ? { ok: false, status: 409, json: async () => ({}) } : { ok: true, status: 200, json: async () => st([0]) };
  };
  d.doc('answers/main').onSnapshot(() => {}, () => {});
  await assert.rejects(d.doc('answers/main').set({ ans: [1] }));
  await win.tick();
  const shown = win.children.filter((n) => !n.hidden);
  assert.ok(shown.some((n) => /questions changed/i.test(n.textContent) && /reload/i.test(n.textContent)), 'a visible banner');
  const posts = () => win.calls.filter((x) => x.opts.method === 'POST').length;
  const before = posts();
  await assert.rejects(d.doc('threads/q0').set({ msgs: [] }));
  await assert.rejects(d.collection('extra').add({ title: 'x' }));
  assert.equal(posts(), before, 'no save sent after the 409');
});

test('doc.onSnapshot fires once at start and again only when the data changed', async () => {
  let cur = st([0]); const win = fakeWin(() => cur); const d = await db(win);
  const seen = []; d.doc('answers/main').onSnapshot((s) => seen.push(s), () => {});
  await flush();
  assert.equal(seen.length, 1); assert.equal(seen[0].exists, true); assert.deepEqual(seen[0].data().ans, [0]);
  await win.tick(); assert.equal(seen.length, 1, 'same data: no new snapshot');
  cur = st([1]); await win.tick(); assert.equal(seen.length, 2); assert.deepEqual(seen[1].data().ans, [1]);
});

test('collection snapshots deliver docs with ids; extra get and add work', async () => {
  const win = fakeWin((url) => (/\/api\/add/.test(url) ? { id: 'x9' } : st([0]))); const d = await db(win);
  const snaps = []; d.collection('threads').onSnapshot((s) => snaps.push(s), () => {});
  await flush();
  assert.equal(snaps[0].docs[0].id, 'q0'); assert.equal(snaps[0].docs[0].data().msgs[0].text, 'hi');
  const got = await d.collection('extra').get(); assert.equal(got.docs[0].id, 'x1'); assert.equal(got.docs[0].data().title, 'More?');
  const ref = await d.collection('extra').add({ title: 'New?' }); assert.equal(ref.id, 'x9');
  assert.deepEqual(JSON.parse(win.calls.find((x) => /\/api\/add/.test(x.url)).opts.body), { collection: 'extra', data: { title: 'New?' }, print: 'p1' });
});

test('sample and comments are not offered locally', async () => {
  const win = fakeWin(() => st([0])); L.install(win, CFG);
  assert.equal(await win.claude.use('sample'), null); assert.equal(await win.claude.use('comments'), null);
});

test('a changed questions fingerprint clears the page state saved in the browser; the same one keeps it', () => {
  const changed = fakeWin(() => ({}), { 'iv:T': '{"ans":[1]}', 'iv-print:T': 'old' }); L.install(changed, CFG);
  assert.equal(changed.ls.has('iv:T'), false); assert.equal(changed.ls.get('iv-print:T'), 'p1');
  const same = fakeWin(() => ({}), { 'iv:T': '{"ans":[1]}', 'iv-print:T': 'p1' }); L.install(same, CFG);
  assert.equal(same.ls.get('iv:T'), '{"ans":[1]}');
});

test('repeated failed polls show a visible "server stopped" banner', async () => {
  const win = fakeWin(() => { throw new Error('connection refused'); }); const d = await db(win);
  d.doc('answers/main').onSnapshot(() => {}, () => {});
  for (let n = 0; n < 4; n++) await win.tick();
  assert.ok(win.children.some((n) => /server stopped/i.test(n.textContent) && !n.hidden));
});

test('adapterScript runs as a page script and defines window.claude.use', async () => {
  const win = fakeWin(() => st([0])); const src = L.adapterScript({ token: 'a</script>b', print: 'p', title: 'T' });
  assert.doesNotMatch(src, /<\/script/i);
  vm.runInNewContext(src, { window: win });
  assert.equal(typeof win.claude.use, 'function');
});
