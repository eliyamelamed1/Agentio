#!/usr/bin/env node
'use strict';
// The research library (docs/research/): one document per topic with a header, and a generated INDEX.md.
//   node src/scripts/research.js [dir]                      list the documents: fresh, overdue or replaced today
//   node src/scripts/research.js --write [dir]              rewrite INDEX.md
//   node src/scripts/research.js --check [dir]              exit 1 when a document lacks a part or INDEX.md is stale
//   node src/scripts/research.js --overdue [dir]            list the documents past their review date (never an error)
//   --today YYYY-MM-DD                                      the day "overdue" is judged for (default: today, UTC)
// The format is written in docs/research/README.md. INDEX.md holds each review date, never a status: a stored "overdue" would go
// stale by a date alone and fail the check. Loads nothing else of the kit. Offline, no dependencies, Node 18+.
const fs = require('fs'); const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'docs', 'research');
/** What `node src/scripts/research.js --check` reads (scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node src/scripts/research.js --check', reads: ['docs/research'] };
const FIELDS = ['Question', 'Date', 'Review by', 'Confidence', 'Status', 'Supports', 'Run'];
const SECTIONS = ['Summary', 'Findings', 'Conclusion', 'Not verified'];
const REVIEW_DAYS = 90;
const NOT_DOCS = new Set(['README.md', 'INDEX.md']);
const DAY = 86400000;

/** The time of a YYYY-MM-DD day, or NaN when it is not a real date. */
function dayOf(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return NaN;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? NaN : t;
}
/** The file a "replaced by <file>" status names, or null. */
const replacedBy = (status) => { const m = /^replaced by `?([^`\s]+\.md)`?$/.exec(status || ''); return m ? m[1] : null; };
/** The topic of a file name: the name without its date and extension. */
const topicOf = (file) => file.replace(/\.md$/, '').replace(/-\d{4}-\d{2}-\d{2}$/, '');

/** One document, parsed: its header fields (before the first section) and its sections in order. */
function parse(file, text) {
  const [head, ...rest] = text.replace(/\r\n/g, '\n').split(/^## /m);
  const fields = {};
  for (const m of head.matchAll(/^- \*\*([^:*]+):\*\* *(.*)$/gm)) fields[m[1].trim()] = m[2].trim();
  const sections = rest.map((s) => { const at = s.indexOf('\n'); return { name: (at < 0 ? s : s.slice(0, at)).trim(), body: at < 0 ? '' : s.slice(at + 1).trim() }; });
  const title = (/^# +(.+)$/m.exec(head) || [])[1] || '';
  return { file, title: title.trim(), fields, sections, date: fields.Date || '', reviewBy: fields['Review by'] || '', status: fields.Status || '', updates: (fields.Updates || '').replace(/`/g, '') };
}
/** The documents of a library folder, by file name. */
function list(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md') && !NOT_DOCS.has(f)).sort().map((f) => parse(f, fs.readFileSync(path.join(dir, f), 'utf8')));
}
const cell = (s) => String(s).replace(/\|/g, '\\|');
/** INDEX.md, from the documents' headers. */
function indexText(recs) {
  const row = (r) => '| [' + r.file + '](' + r.file + ')' + (r.updates ? ' (updates ' + r.updates + ')' : '') + ' | ' + ['Question', 'Date', 'Review by', 'Confidence', 'Status', 'Supports'].map((k) => cell(r.fields[k] || '')).join(' | ') + ' |';
  return '# Research index\n\nGenerated from the documents\' headers by `node src/scripts/research.js --write`. Never edit it by hand.\n'
    + 'Read it before researching: reuse the topic\'s main document. Past its "Review by" date a document is overdue\n'
    + '(`node src/scripts/research.js --overdue`): re-check its key claims before using it. The format: [README.md](README.md).\n\n'
    + '| Document | Question | Date | Review by | Confidence | Status | Supports |\n|---|---|---|---|---|---|---|\n' + recs.map(row).join('\n') + (recs.length ? '\n' : '');
}
/** The problems of one document's own text: header fields, dates, sections. */
function checkDoc(r) {
  const P = []; const bad = (what) => P.push(r.file + ': ' + what);
  if (!r.title) bad('needs a title line (# ...)');
  const missing = FIELDS.filter((k) => !r.fields[k]);
  if (missing.length) bad('needs the header field ' + missing.map((k) => '"- **' + k + ':** ..."').join(', '));
  const date = dayOf(r.date); const review = dayOf(r.reviewBy);
  if (r.date && Number.isNaN(date)) bad('Date is not a real YYYY-MM-DD date: ' + r.date);
  if (r.reviewBy && Number.isNaN(review)) bad('Review by is not a real YYYY-MM-DD date: ' + r.reviewBy);
  if (!Number.isNaN(date) && !Number.isNaN(review)) {
    if (review < date) bad('Review by (' + r.reviewBy + ') is before Date (' + r.date + ')');
    else if (review - date > REVIEW_DAYS * DAY) bad('Review by (' + r.reviewBy + ') is more than ' + REVIEW_DAYS + ' days after Date (' + r.date + '): shorten it');
  }
  if (r.fields.Confidence && !/^(high|medium|low)\b/.test(r.fields.Confidence)) bad('Confidence is high, medium or low, not "' + r.fields.Confidence + '"');
  if (r.status && r.status !== 'current' && !replacedBy(r.status)) bad('Status is "current" or "replaced by <file>.md", not "' + r.status + '"');
  const names = r.sections.map((s) => s.name);
  for (const h of SECTIONS) if (!names.includes(h)) bad('needs the section "## ' + h + '"');
  if (names.includes('Summary') && names[0] !== 'Summary') bad('Summary must come first, before "## ' + names[0] + '"');
  const body = (h) => (r.sections.find((s) => s.name === h) || { body: null }).body;
  if (body('Summary') === '') bad('Summary is empty');
  if (body('Not verified') === '') bad('Not verified is empty (write "none")');
  const ids = body('Findings') === null ? null : [...body('Findings').matchAll(/^(?:[-*] |#+ )\*{0,2}(F\d+)\b/gm)].map((m) => m[1]);
  if (ids && !ids.includes('F1')) bad('Findings needs numbered findings, starting at "- **F1** ..."');
  if (ids) for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) bad('finding ' + id + ' is numbered twice');
  return P;
}
/** Every problem of a library: each document, the links between them, one main document per topic, and a current INDEX.md. */
function check(dir) {
  const recs = list(dir); const by = Object.fromEntries(recs.map((r) => [r.file, r])); const P = recs.flatMap(checkDoc);
  const mains = {};
  for (const r of recs) {
    const next = replacedBy(r.status);
    if (next && !by[next]) P.push(r.file + ': Status names ' + next + ', which is not in this folder');
    if (r.updates && !by[r.updates]) P.push(r.file + ': Updates names ' + r.updates + ', which is not in this folder');
    else if (r.updates && by[r.updates].updates) P.push(r.file + ': Updates names ' + r.updates + ', itself a sub-document: name the main document');
    if (r.updates || next) continue;
    const topic = topicOf(r.file);
    if (mains[topic]) P.push(r.file + ': same topic as ' + mains[topic] + ': update that main document, or add "- **Updates:** ' + mains[topic] + '" (never a copy)');
    else mains[topic] = r.file;
  }
  const index = path.join(dir, 'INDEX.md');
  if (!fs.existsSync(index) || fs.readFileSync(index, 'utf8').replace(/\r\n/g, '\n') !== indexText(recs)) P.push('INDEX.md is out of date: run node src/scripts/research.js --write');
  return P;
}
/** The current documents past their review date on the given day (YYYY-MM-DD). */
const overdue = (recs, today) => recs.filter((r) => !replacedBy(r.status) && dayOf(r.reviewBy) < dayOf(today));
/** fresh, overdue or replaced, on the given day. */
const stateOf = (r, today) => (replacedBy(r.status) ? 'replaced' : overdue([r], today).length ? 'overdue' : 'fresh');

module.exports = { CHECKED, DIR, REVIEW_DAYS, list, indexText, check, overdue, stateOf };

if (require.main === module) {
  const a = process.argv.slice(2); const at = a.indexOf('--today');
  const today = at >= 0 ? a.splice(at, 2)[1] : new Date().toISOString().slice(0, 10);
  if (Number.isNaN(dayOf(today))) { console.error('--today needs a YYYY-MM-DD date'); process.exit(1); }
  const dir = path.resolve(a.find((x) => !x.startsWith('--')) || DIR); const recs = list(dir);
  if (a.includes('--write')) { fs.writeFileSync(path.join(dir, 'INDEX.md'), indexText(recs)); console.log('INDEX.md written (' + recs.length + ' documents).'); }
  else if (a.includes('--check')) { const p = check(dir); if (p.length) { console.error(p.join('\n')); process.exit(1); } console.log('Research OK: ' + recs.length + ' documents, INDEX.md is current.'); }
  else if (a.includes('--overdue')) { const late = overdue(recs, today); console.log(late.length ? late.map((r) => r.file + ' · review by ' + r.reviewBy + ' · ' + r.title).join('\n') : 'No research is overdue (' + recs.length + ' documents, ' + today + ').'); }
  else for (const r of recs) console.log(r.file + ' · ' + r.date + ' · review by ' + r.reviewBy + ' · ' + stateOf(r, today) + ' · ' + r.title);
}
