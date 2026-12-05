'use strict';
// Cards: one task = one Markdown file in the project's cards folder (factory.cardsDir, default backlog/), named <id>-<slug>.md.
// Frontmatter: id, title, status, tier, kind, size, tracker, created, updated (and trackerPending / trackerRetry while a change waits
// for the tracker). Body: the sections of templates/card.md. Plain text on purpose: a person reads and edits a card like any doc, and
// git keeps its history; no database, no service.
const fs = require('fs'); const path = require('path');

const STATUSES = ['intake', 'ready', 'building', 'gate-b', 'done', 'dropped'];
const SECTIONS = ['Problem', 'Acceptance', 'Not doing', 'What else can break', 'Open questions'];
const REQUIRED = SECTIONS.slice(0, 4);
const FIELDS = ['title', 'status', 'tier', 'kind', 'size', 'tracker']; // what `set` may change; the rest is the factory's
const ORDER = ['id', 'title', 'status', 'tier', 'kind', 'size', 'tracker', 'created', 'updated', 'dropReason', 'trackerPending', 'trackerRetry', 'stopped', 'trackerNote'];
const ID_WIDTH = 4;
// Words that say nothing a test can check. A line with one of them needs a number or a thing a person can see instead.
const VAGUE = ['looks good', 'works well', 'works fine', 'works properly', 'as expected', 'user-friendly', 'user friendly', 'intuitive', 'seamless', 'nice', 'fast enough', 'properly'];
const GWT = /\bgiven\b[\s\S]*\bwhen\b[\s\S]*\bthen\b/i; const CHECK = /\S\s*(→|->)\s*\S/;

/** { meta, body } of a card's text. */
function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(String(text)); const meta = {};
  if (m) for (const l of m[1].split(/\r?\n/)) { const k = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(l); if (k) meta[k[1]] = k[2].trim(); }
  return { meta, body: m ? String(text).slice(m[0].length) : String(text) };
}
/** The card's text again: known fields in a fixed order, then any others, then the body as it was. */
function serialize(meta, body) {
  const keys = ORDER.filter((k) => k in meta).concat(Object.keys(meta).filter((k) => !ORDER.includes(k)));
  return '---\n' + keys.map((k) => (meta[k] === '' ? k + ':' : k + ': ' + meta[k])).join('\n') + '\n---\n' + body;
}
/** Section name → its lines that carry content: no blank line, no HTML comment, no bare "-"; a leading "- " is dropped. */
function sections(body) {
  const out = {}; let cur = null;
  for (const raw of String(body).replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(raw); if (h) { cur = h[1]; out[cur] = []; continue; }
    const l = raw.trim().replace(/^[-*]\s*/, ''); if (cur && l) out[cur].push(l);
  }
  return out;
}
function read(file) { const text = fs.readFileSync(file, 'utf8'); const p = parse(text); return { file, meta: p.meta, body: p.body, sections: sections(p.body) }; }
const pad = (n) => String(Number(n)).padStart(ID_WIDTH, '0');
/** Every card of an absolute folder, by id. A file that is not <digits>-<slug>.md is not a card. */
function list(dir) {
  let names = []; try { names = fs.readdirSync(dir); } catch (e) { return []; }
  return names.filter((n) => /^\d+-[a-z0-9-]+\.md$/.test(n)).sort().map((n) => read(path.join(dir, n)));
}
/** The card with this id ("7" or "0007"), or null. */
const find = (cards, id) => (/^\d+$/.test(String(id)) ? cards.find((c) => Number(c.meta.id) === Number(id)) || null : null);
const SLUG_MAX = 50;
const slug = (t) => require('./kit').engine('flow-decisions').slug(t, SLUG_MAX, 'task'); // the kit's one slug
/** A new intake card from the template in folder dir (absolute). Returns { id, name }. */
function create(dir, title, date, template) {
  fs.mkdirSync(dir, { recursive: true });
  const id = pad(list(dir).reduce((n, c) => Math.max(n, Number(c.meta.id) || 0), 0) + 1);
  const name = id + '-' + slug(title) + '.md'; const fill = { id, title: String(title).replace(/\s+/g, ' ').trim(), date };
  fs.writeFileSync(path.join(dir, name), template.replace(/\{\{(id|title|date)\}\}/g, (m, k) => fill[k]));
  return { id, name };
}
/** Changes fields (value null = remove the field) and stamps updated. */
function update(card, changes, date) {
  const meta = Object.assign({}, card.meta); for (const [k, v] of Object.entries(changes)) { if (v === null) delete meta[k]; else meta[k] = String(v); }
  meta.updated = date; fs.writeFileSync(card.file, serialize(meta, card.body)); return Object.assign({}, card, { meta });
}
const acceptance = (card) => (card.sections.Acceptance || []).slice();
/** Is a line of "Open questions" a real question? "none" (any case) is not. */
const openQs = (card) => (card.sections['Open questions'] || []).filter((l) => !/^none\.?$/i.test(l));
/** What keeps a card from being ready to build. opts: { tiers: [names], setTier: 'the command that sets it' }. */
function check(card, opts) {
  const o = opts || {}; const p = [];
  for (const s of REQUIRED) if (!(card.sections[s] || []).length) p.push(s + ' is empty');
  if (!card.meta.tier) p.push('No risk tier: set it with ' + (o.setTier || 'set <id> tier <name>'));
  else if (o.tiers && !o.tiers.includes(card.meta.tier)) p.push('Unknown risk tier "' + card.meta.tier + '": one of ' + o.tiers.join(', '));
  acceptance(card).forEach((l, i) => {
    const show = '("' + (l.length > 80 ? l.slice(0, 79) + '…' : l) + '")';
    if (!GWT.test(l) && !CHECK.test(l)) p.push('Acceptance line ' + (i + 1) + ' is not testable ' + show + ': write "Given …, when …, then …" or "<check> → <how it is proven>"');
    else { const v = VAGUE.find((w) => new RegExp('\\b' + w.replace(/[-\s]/g, '[-\\s]') + '\\b', 'i').test(l)); if (v) p.push('Acceptance line ' + (i + 1) + ' is not testable ' + show + ': "' + v + '" is not a check; say what is measured or seen'); }
  });
  const q = openQs(card); if (q.length) p.push('Open questions: ' + q.length + ' still open (' + q.slice(0, 2).join('; ') + (q.length > 2 ? '; …' : '') + '). Ask them in a question round first.');
  return p;
}
module.exports = { STATUSES, SECTIONS, FIELDS, parse, serialize, sections, read, list, find, create, update, acceptance, check, pad, slug };
