#!/usr/bin/env node
'use strict';
// The factory's commands, run by the agent from the project folder (installed: node .claude/factory/cli.js <cmd>):
//   new "<title>"            an intake card with the next id          list | show <id> | status
//   set <id> <field> <value> title, status, tier, kind, size, tracker (each validated). status: only intake, ready (the check passes)
//                            or dropped "<reason>"; building, gate-b and done are the engine's, on the user's approvals
//   check <id>               is the card ready to build?              start <id>   opens a flow for it (flow-state start --card)
//   sync [<id>]              sends waiting status changes to the tracker (never fails on a network error)
//   weekly-check done|failed|status
// In a home: --project <name> picks the project (else the one the folder is in). Offline except sync and new with a tracker.
const path = require('path'); const cp = require('child_process');
const K = require('./kit'); const F = require('./lib'); const C = require('./cards'); const W = require('./weekly');
const L = K.lib(); const H = K.homes();
const fail = (msg) => { process.stderr.write('[factory] ' + msg + '\n'); process.exit(1); };
const say = (msg) => process.stdout.write(msg + '\n');
const argv = process.argv.slice(2); const pi = argv.indexOf('--project'); const pick = pi >= 0 ? argv.splice(pi, 2)[1] : null;
const [verb, ...rest] = argv;
const root = L.projectDir({ cwd: process.cwd() }); const home = H.isHome(root) ? root : null;

if (verb === 'weekly-check') {
  const wr = W.rootOf(root); const line = W.command(L, wr, rest[0], L.readJson(wr + '/agentio.config.json', {})); // per home, as the rule
  if (!line) fail('usage: weekly-check done | failed | status'); say(line); process.exit(0);
}
/** The project: --project, else the folder we are in (a home's project or the home), else the repo. */
function projectDir() {
  if (!home) { if (pick) fail('--project works only in a home.'); return root; }
  if (pick) { const p = H.byName(home, pick); if (!p) fail('no project "' + pick + '". Projects: ' + ['home'].concat(H.names(home)).join(', ')); return p; }
  return H.projectOf(home, process.cwd()) || home;
}
const dir = projectDir();
if (!F.enabled(dir)) fail(F.OFF);
const bad = F.configProblems(dir); if (bad.length) fail(bad.join('\n[factory] '));
if (verb !== 'start') for (const w of F.warnings(dir)) process.stderr.write(w + '\n'); // start: flow-state prints it with "Flow opened" (once per command)
const f = F.folder(dir); if (f.error) fail(f.error);
for (const l of F.reconcile(dir)) say(l); // what a hand edit claimed and the engine never set is put back, one line each
const card = (id) => F.find(dir, id) || fail('No card ' + id + '. Cards: ' + (F.cards(dir).map((c) => c.meta.id).join(', ') || 'none') + '.');
const rel = (c) => F.relFile(dir, c);

async function main() {
  if (verb === 'new') {
    const title = rest.join(' ').trim(); if (!title) fail('give the title: new "<title>"');
    const tpl = require('fs').readFileSync(path.join(__dirname, 'templates', 'card.md'), 'utf8');
    const made = C.create(f.abs, title, F.today(), tpl); let c = F.find(dir, made.id);
    say('Card ' + made.id + ' created: ' + rel(c) + ' (status intake). Fill Problem, Acceptance, Not doing, What else can break; set tier, kind, size.');
    if (F.tracked(dir)) { c = C.update(c, { trackerPending: 'intake' }, F.today()); await F.sync(dir, { say }); }
    return;
  }
  if (verb === 'list') { for (const c of F.cards(dir)) say(c.meta.id + ' · ' + c.meta.status + ' · ' + (c.meta.tier || '(no tier)') + ' · ' + c.meta.title); return; }
  if (verb === 'show') {
    const c = card(rest[0]); const T = K.team(); const m = T.modelFor({ kind: c.meta.kind, size: c.meta.size, model: c.meta.model });
    const from = { card: 'set on the card', kind: 'from its kind', size: 'from its size', default: 'the default' }[m.source];
    say(require('fs').readFileSync(c.file, 'utf8').trimEnd()); say('Model: ' + T.label(m) + ' (' + from + ')'); return;
  }
  if (verb === 'set') {
    const [id, field, ...v] = rest; const value = v.join(' ').trim(); const c = card(id);
    if (!C.FIELDS.includes(field)) fail('field must be one of: ' + C.FIELDS.join(', '));
    if (field === 'status') return setStatus(c, value);
    const T = K.team().loadTable(); const allowed = { tier: F.tierNames(dir), kind: Array.from(new Set(Object.keys(T.kinds).concat(Object.keys(T.tiers)))), size: Object.keys(T.sizes) }[field];
    if (allowed && !allowed.includes(field === 'size' ? value.toUpperCase() : value)) fail(field + ' must be one of: ' + allowed.join(', '));
    if (field === 'title' && !value) fail('a card needs a title');
    C.update(c, { [field]: field === 'size' ? value.toUpperCase() : value }, F.today());
    say('Card ' + c.meta.id + ': ' + field + ' = ' + value + '.'); return;
  }
  if (verb === 'check') { const c = card(rest[0]); const p = F.checkCard(dir, c); if (p.length) fail('Card ' + c.meta.id + ' is not ready:\n- ' + p.join('\n- ')); say('Card ' + c.meta.id + ' is ready to build.'); return; }
  if (verb === 'start') {
    const c = card(rest[0]); if (!c.meta.tier) fail(F.prepareStart(dir, c.meta.id, []).error);
    const args = [path.join(K.HOOKS, 'flow-state.js'), 'start', F.typeOf(c.meta.kind), c.meta.title, '--card', c.meta.id].concat(home ? ['--project', H.nameOf(home, dir)] : []);
    const r = cp.spawnSync(process.execPath, args, { cwd: process.cwd(), encoding: 'utf8', env: process.env });
    process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || ''); process.exit(r.status === null ? 1 : r.status);
  }
  if (verb === 'status') {
    const all = F.cards(dir); const by = C.STATUSES.map((s) => s + ' ' + all.filter((c) => c.meta.status === s).length).join(' · ');
    const st = L.readState(dir); say('Cards: ' + by + '.'); say(st && st.card && L.isOn(st) ? 'Open flow: card ' + st.card.id + ' (' + st.card.tier + '), phase ' + st.phase + '.' : 'No card in an open flow.'); return;
  }
  if (verb === 'sync') { const r = await F.sync(dir, { say }); if (r.failed) say(r.failed + ' change(s) wait on their cards.'); return; }
  fail('usage: new "<title>" | list | show <id> | set <id> <field> <value> | check <id> | start <id> | status | sync | weekly-check done|failed|status');
}
/** set <id> status: intake, ready (only when the check passes) or dropped "<reason>"; never while a flow is open for the card. */
function setStatus(c, value) {
  const m = /^(\S+)\s*([\s\S]*)$/.exec(value) || []; const st = m[1] || ''; const why = (m[2] || '').replace(/^["']|["']$/g, '').trim();
  if (F.ENGINE.includes(st)) fail('status ' + st + ' is set by the engine on the user\'s approvals (plan ok: building; explain page: gate-b; explain ok: done). set may set: ' + F.SETTABLE.join(', ') + '.');
  if (!F.SETTABLE.includes(st)) fail('status must be one of: ' + F.SETTABLE.join(', ') + ' (building, gate-b and done are set by the engine).');
  const s = L.readState(dir);
  if (s && !s.corrupt && s.active && s.card && Number(s.card.id) === Number(c.meta.id)) fail('a flow is open for card ' + c.meta.id + ' (phase ' + s.phase + '): the engine sets its status. Close the flow first (the user: /flow stop) or reset it (/flow reset), then set the status.');
  if (st === 'ready') { const p = F.checkCard(dir, c); if (p.length) fail('Card ' + c.meta.id + ' cannot be ready:\n- ' + p.join('\n- ')); }
  if (st === 'dropped' && !why) fail('give the reason: set ' + c.meta.id + ' status dropped "<reason>"');
  F.setStatus(dir, c.meta.id, st, null, st === 'dropped' ? { dropReason: why.replace(/\s+/g, ' ').slice(0, 200) } : { dropReason: null });
  say('Card ' + c.meta.id + ': status = ' + st + (st === 'dropped' ? ' (' + why + ')' : '') + '.');
}
main().catch((e) => fail(String((e && e.message) || e)));
