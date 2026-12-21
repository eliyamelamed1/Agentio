#!/usr/bin/env node
'use strict';
// The factory's commands, run by the agent from the project folder (installed: node .claude/factory/cli.js <cmd>):
//   new "<title>"            an intake card with the next id          list | show <id> | status
//   set <id> <field> <value> title, status, tier, kind, size, tracker (each validated). status: intake, ready (the check passes),
//                            building, done, or dropped "<reason>"
//   check <id>               is the card ready to build?
//   start <id>               the card is approved: opens the task in the core (core/cli.js start "<title>" --issue <id>), status building
//   sync [<id>]              sends waiting status changes to the tracker (never fails on a network error)
//   weekly-check done|failed|status
// Offline except sync and new with a tracker.
const path = require('path'); const fs = require('fs'); const cp = require('child_process');
const K = require('./kit'); const F = require('./lib'); const C = require('./cards'); const W = require('./weekly');
const fail = (msg) => { process.stderr.write('[factory] ' + msg + '\n'); process.exit(1); };
const say = (msg) => process.stdout.write(msg + '\n');
const [verb, ...rest] = process.argv.slice(2);
const dir = K.projectDir();

if (verb === 'weekly-check') {
  const wr = W.rootOf(dir); const line = W.command(K, wr, rest[0], K.readJson(wr + '/agentio.config.json', {}));
  if (!line) fail('usage: weekly-check done | failed | status'); say(line); process.exit(0);
}
if (!F.enabled(dir)) fail(F.OFF);
const bad = F.configProblems(dir); if (bad.length) fail(bad.join('\n[factory] '));
for (const w of F.warnings(dir)) process.stderr.write(w + '\n');
const f = F.folder(dir); if (f.error) fail(f.error);
const card = (id) => F.find(dir, id) || fail('No card ' + id + '. Cards: ' + (F.cards(dir).map((c) => c.meta.id).join(', ') || 'none') + '.');
const rel = (c) => F.relFile(dir, c);
const CORE = path.join(__dirname, '..', 'core', 'cli.js'); // sources: src/core; installed: .claude/core (beside .claude/factory)

async function main() {
  if (verb === 'new') {
    const title = rest.join(' ').trim(); if (!title) fail('give the title: new "<title>"');
    const tpl = fs.readFileSync(path.join(__dirname, 'templates', 'card.md'), 'utf8');
    const made = C.create(f.abs, title, F.today(), tpl); let c = F.find(dir, made.id);
    say('Card ' + made.id + ' created: ' + rel(c) + ' (status intake). Fill Problem, Acceptance, Not doing, What else can break; set tier, kind, size.');
    if (F.tracked(dir)) { c = C.update(c, { trackerPending: 'intake' }, F.today()); await F.sync(dir, { say }); }
    return;
  }
  if (verb === 'list') { for (const c of F.cards(dir)) say(c.meta.id + ' · ' + c.meta.status + ' · ' + (c.meta.tier || '(no tier)') + ' · ' + c.meta.title); return; }
  if (verb === 'show') {
    const c = card(rest[0]); const T = K.team(); const m = T.modelFor({ kind: c.meta.kind, size: c.meta.size, model: c.meta.model });
    const from = { card: 'set on the card', kind: 'from its kind', size: 'from its size', default: 'the default' }[m.source];
    say(fs.readFileSync(c.file, 'utf8').trimEnd()); say('Model: ' + T.label(m) + ' (' + from + ')'); return;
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
    const c = card(rest[0]); const why = startProblem(c); if (why) fail(why);
    const r = cp.spawnSync(process.execPath, [CORE, 'start', c.meta.title, '--issue', String(Number(c.meta.id))], { cwd: dir, encoding: 'utf8', env: process.env });
    process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
    if (r.status === 0) F.setStatus(dir, c.meta.id, 'building');
    process.exit(r.status === null ? 1 : r.status);
  }
  if (verb === 'status') {
    const all = F.cards(dir); const by = C.STATUSES.map((s) => s + ' ' + all.filter((c) => c.meta.status === s).length).join(' · ');
    say('Cards: ' + by + '.'); return;
  }
  if (verb === 'sync') { const r = await F.sync(dir, { say }); if (r.failed) say(r.failed + ' change(s) wait on their cards.'); return; }
  fail('usage: new "<title>" | list | show <id> | set <id> <field> <value> | check <id> | start <id> | status | sync | weekly-check done|failed|status');
}
/** A card that may start: a tier of the table, intake or ready, and a passing check. Returns why not, or null. */
function startProblem(c) {
  if (!c.meta.tier) return 'A card with no risk tier is refused at intake. Set it: ' + F.setTierCmd(dir, c.meta.id) + ' (risk-tiers.md says which).';
  if (!F.tierNames(dir).includes(c.meta.tier)) return 'card ' + c.meta.id + ' has an unknown tier "' + c.meta.tier + '": one of ' + F.tierNames(dir).join(', ') + '.';
  if (!['intake', 'ready'].includes(c.meta.status)) return 'card ' + c.meta.id + ' is ' + c.meta.status + '; only an intake or ready card starts.';
  const p = F.checkCard(dir, c); return p.length ? 'card ' + c.meta.id + ' is not ready: ' + p.join('; ') : null;
}
/** set <id> status: intake, ready (only when the check passes), building, done or dropped "<reason>". */
function setStatus(c, value) {
  const m = /^(\S+)\s*([\s\S]*)$/.exec(value) || []; const st = m[1] || ''; const why = (m[2] || '').replace(/^["']|["']$/g, '').trim();
  if (!F.SETTABLE.includes(st)) fail('status must be one of: ' + F.SETTABLE.join(', ') + '.');
  if (st === 'ready') { const p = F.checkCard(dir, c); if (p.length) fail('Card ' + c.meta.id + ' cannot be ready:\n- ' + p.join('\n- ')); }
  if (st === 'dropped' && !why) fail('give the reason: set ' + c.meta.id + ' status dropped "<reason>"');
  F.setStatus(dir, c.meta.id, st, st === 'dropped' ? { dropReason: why.replace(/\s+/g, ' ').slice(0, 200) } : { dropReason: null });
  say('Card ' + c.meta.id + ': status = ' + st + (st === 'dropped' ? ' (' + why + ')' : '') + '.');
}
main().catch((e) => fail(String((e && e.message) || e)));
