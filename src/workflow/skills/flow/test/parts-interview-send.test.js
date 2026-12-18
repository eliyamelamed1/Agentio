'use strict';
// Plan and Auto mode SEND the answers to Claude through the "comments" capability (sendToClaude); the clipboard is the fallback.
//   available -> sendToClaude({anchor, text}), text <= 4 KiB UTF-8, status "Sent to Claude", the clipboard untouched; Auto's text ends "Mode: auto".
//   canSendToClaude not "available", no comments capability, or a rejected send -> the clipboard as before, status "Copied — paste it in the chat".
//   Nothing is sent on load. The db save (answers/main {ans, submitted, mode}) happens in every case.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const I = require('../parts/interview.js');
const { pageScript } = require('./live-page.js');
const data = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pages', 'questions-groups.json'), 'utf8'));

function boot(comments, clip, stamp) {
  const h = I.interviewPage(data());
  const run = pageScript(h); // the page's own script; the live look's scripts (every page, 18 Dec) follow it
  const els = {}; const timers = []; const sets = []; const copied = [];
  const el = (id) => els[id] || (els[id] = {
    id, style: {}, dataset: {}, firstChild: {}, hidden: false, disabled: false, textContent: '', innerHTML: '', value: '', on: {},
    addEventListener(t, f) { this.on[t] = f; }, focus() {}, querySelector() { return null; }, closest() { return null; },
  });
  const db = { doc: (p) => ({ set: (o) => { sets.push({ path: p, data: o }); return Promise.resolve(); }, onSnapshot() {} }),
    collection: () => ({ onSnapshot() {}, get: () => Promise.resolve({ docs: [] }), add: () => Promise.resolve({ id: 'x' }) }) };
  const ctx = vm.createContext({
    document: { documentElement: { lang: 'en' }, getElementById: el, querySelector: (s) => (stamp && s === 'meta[name="flow-page"]' ? { content: stamp } : null) }, window: { claude: { use: (n) => Promise.resolve(n === 'db' ? db : n === 'comments' ? comments : null) } },
    navigator: { clipboard: clip || { writeText: (t) => { copied.push(t); return Promise.resolve(); } } },
    setTimeout: (f) => { timers.push(f); return 0; }, setInterval: () => 0, Date, JSON, Set, Math, Array, Object, String, Number, Promise, parseFloat, isFinite, encodeURIComponent,
  });
  vm.runInContext(run, ctx);
  const flush = async () => { for (let k = 0; k < 5; k++) { while (timers.length) timers.shift()(); await new Promise((r) => setImmediate(r)); } };
  return { el, sets, copied, flush };
}
async function answerAll(b) {
  await b.flush();
  for (let k = 0; k < 20 && b.el('plan').hidden; k++) {
    b.el('opts').on.click({ target: { closest: (s) => (s === '.opt[data-k]' ? { dataset: { k: '0' } } : null) } });
    await b.flush();
  }
}
const stub = (over) => {
  const sent = []; const anchors = [];
  const c = Object.assign({ canSendToClaude: async () => 'available', anchorFor: async (e) => { anchors.push(e); return { id: 'a1' }; },
    sendToClaude: async (o) => { sent.push(o); } }, over || {});
  return { c, sent, anchors };
};
const submitted = (b) => b.sets.filter((s) => s.path === 'answers/main' && s.data.submitted).pop().data;

test('nothing is sent on load or while answering', async () => {
  const s = stub(); const b = boot(s.c); await answerAll(b);
  assert.equal(s.sent.length, 0); assert.equal(b.copied.length, 0);
});

test('Plan: available -> sendToClaude gets the answers (anchored on the button), no clipboard, status "Sent to Claude"', async () => {
  const s = stub(); const b = boot(s.c); await answerAll(b);
  b.el('plan').on.click(); await b.flush();
  assert.equal(s.sent.length, 1); assert.equal(b.copied.length, 0);
  assert.deepEqual(s.sent[0].anchor, { id: 'a1' }); assert.equal(s.anchors[0], b.el('plan'));
  assert.equal(s.sent[0].text.split('\n').pop(), 'Mode: plan'); assert.equal(s.sent[0].text.match(/^Mode:/gm).length, 1);
  assert.ok(Buffer.byteLength(s.sent[0].text, 'utf8') <= 4096);
  assert.equal(b.el('copied').textContent, 'Sent to Claude');
  assert.equal(submitted(b).mode, 'plan');
});

test('an unanswered question reads NOT ANSWERED in the sent text', async () => {
  const s = stub(); const b = boot(s.c); await b.flush();
  b.el('plan').on.click(); await b.flush();
  assert.equal(s.sent.length, 1); assert.match(s.sent[0].text, /^1\. .* NOT ANSWERED$/m);
});

test('Auto: the sent text is the Plan text with its last line "Mode: auto" instead of "Mode: plan"', async () => {
  const sp = stub(); const p = boot(sp.c); await answerAll(p); p.el('plan').on.click(); await p.flush();
  const sa = stub(); const a = boot(sa.c); await answerAll(a); a.el('auto').on.click(); await a.flush();
  assert.equal(sa.sent.length, 1); assert.equal(a.copied.length, 0);
  assert.equal(sa.sent[0].text.split('\n').slice(0, -1).join('\n'), sp.sent[0].text.split('\n').slice(0, -1).join('\n'));
  assert.equal(sa.sent[0].text.match(/^Mode:/gm).length, 1);
  assert.equal(sa.sent[0].text.split('\n').pop(), 'Mode: auto');
  assert.equal(submitted(a).mode, 'auto');
  assert.equal(a.el('copied').textContent, 'Sent to Claude');
});

test('canSendToClaude "no_session" -> the clipboard, nothing sent', async () => {
  const s = stub({ canSendToClaude: async () => 'no_session' }); const b = boot(s.c); await answerAll(b);
  b.el('auto').on.click(); await b.flush();
  assert.equal(s.sent.length, 0); assert.equal(b.copied.length, 1);
  assert.equal(b.copied[0].split('\n').pop(), 'Mode: auto');
  assert.equal(b.el('copied').textContent, 'Copied \u2014 paste it in the chat');
  assert.equal(submitted(b).mode, 'auto');
});

test('a rejected sendToClaude (any code) -> the clipboard with the same text', async () => {
  for (const code of ['consent_required', 'forbidden', 'claude_unavailable', 'thread_limit', 'rate_limited']) {
    const s = stub({ sendToClaude: async () => { const e = new Error(code); e.code = code; throw e; } });
    const b = boot(s.c); await answerAll(b);
    b.el('plan').on.click(); await b.flush();
    assert.equal(b.copied.length, 1, code); assert.equal(b.el('copied').textContent, 'Copied \u2014 paste it in the chat', code);
  }
});

test('no comments capability (null) -> the clipboard as before', async () => {
  const b = boot(null); await answerAll(b);
  b.el('plan').on.click(); await b.flush();
  assert.equal(b.copied.length, 1); assert.equal(b.el('copied').textContent, 'Copied \u2014 paste it in the chat');
});

test('the clipboard rejects -> "Could not copy", never "Copied", and the text sits in a selectable box', async () => {
  const b = boot(null, { writeText: () => Promise.reject(new Error('denied')) }); await answerAll(b);
  b.el('plan').on.click(); await b.flush();
  assert.equal(b.el('copied').textContent, 'Could not copy \u2014 select the text and copy it');
  assert.equal(b.el('copybox').hidden, false);
  assert.equal(b.el('copybox').value.split('\n').pop(), 'Mode: plan');
});

test('the page stamp: the sent text carries "Page: <stamp>" right before its Mode line (flow-press.js counts only this page)', async () => {
  const s = stub(); const b = boot(s.c, null, '0123456789abcdef'); await answerAll(b); b.el('auto').on.click(); await b.flush();
  assert.deepEqual(s.sent[0].text.split('\n').slice(-2), ['Page: 0123456789abcdef', 'Mode: auto']);
});
