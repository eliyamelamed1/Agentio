#!/usr/bin/env node
'use strict';
// Rebuild the board's interview pages from the parts (parts/interview.js), keeping the saved answers valid.
//   node src/scripts/rebuild-interviews.js --issues 102[,86] --from <board folder>/ --out <dir>
// <board folder> holds ivmap.json { issue: url }, q.json (the board questions) and interviews/<n>/index.html (the old pages, their data
// embedded as `const Q = [...]`). Writes <out>/<n>/index.html and prints one JSON line per issue {issue, questions, url}.
// The saved answers (answers/main {ans:[option index | own text], mode, submitted}) point at question and option INDEXES, so the question
// count, the question order and every option count and order must stay as they were: anything else is refused (exit 1), nothing written.
// Questions are grouped by topic (Behavior, Scope, Verification, Cost & limits), never by importance.
const fs = require('fs'); const path = require('path');
const { interviewPage } = require('../workflow/skills/flow/parts/interview.js');

const TOPIC_RULES = [ // first match wins; a question that matches none is Behavior
  ['Verification', /\b(test|tests|check|verify|proof|prove|screenshot|measure|eval|review|accept|acceptance)\b/i],
  ['Cost & limits', /\b(cost|limit|limits|budget|token|tokens|time|long|cap|size|max|price|fast|slow|how many|how much)\b/i],
  ['Scope', /\b(which|include|only|scope|cover|order|first|ship|every|all|part of|in this|out of)\b/i],
];
const TOPICS = ['Behavior', 'Scope', 'Verification', 'Cost & limits'];
const strip = (s) => String(s).replace(/`/g, '').replace(/\*\*/g, '');
const topicOf = (title, given) => {
  if (TOPICS.includes(given)) return given;
  const hit = TOPIC_RULES.find((r) => r[1].test(title));
  return hit ? hit[0] : 'Behavior';
};

// "+ pros. − cons" (the old pages' one-line form) -> {pros, cons}
function splitLine(d) {
  const s = String(d || '').trim(); if (!s) return {};
  const m = s.match(/^(?:\+\s*([\s\S]*?))?(?:\s*\u2212\s*([\s\S]*?))?$/);
  const pros = m && m[1] ? [m[1]] : []; const cons = m && m[2] ? [m[2]] : [];
  return pros.length || cons.length ? { pros, cons } : { gives: s };
}

// the old page's data: {title, q:[{sec, title, short, hint, opts:[{t, d, rec}]}]}
function readOld(html) {
  const q = html.match(/const Q = (\[[\s\S]*?\]);\s*\n\s*(?:function buildLines|const lab\b)/);
  if (!q) throw new Error('refused: the old page holds no question list (const Q = [...])');
  const t = html.match(/const TITLE = ("(?:[^"\\]|\\.)*")/);
  return { title: t ? JSON.parse(t[1]) : '', q: JSON.parse(q[1]) };
}

// the answers keep their meaning only when this holds: same questions in the same order, same options per question
function sameShape(oldQ, newQ) {
  if (oldQ.length !== newQ.length) throw new Error('refused: question count would change (' + oldQ.length + ' -> ' + newQ.length + ')');
  oldQ.forEach((q, k) => { if (q.title !== newQ[k].title) throw new Error('refused: question order would change at question ' + (k + 1)); });
  oldQ.forEach((q, k) => {
    const a = q.opts.length; const b = newQ[k].opts.length;
    if (a !== b) throw new Error('refused: option count would change for question ' + (k + 1) + ' (' + a + ' -> ' + b + ')');
    q.opts.forEach((o, j) => { if (o.t !== newQ[k].opts[j].t) throw new Error('refused: option order would change at question ' + (k + 1) + ', option ' + (j + 1)); });
  });
  return true;
}

// the built page's own data (its `const D = {...}`) -> the questions as the page script holds them
const builtQ = (html) => { const m = html.match(/const D = (\{[\s\S]*?\});\nconst CERT_GOAL/); if (!m) throw new Error('refused: the built page holds no data'); return JSON.parse(m[1]).q; };

function toData(old, board) {
  const questions = old.q.map((q, k) => {
    const b = board.find((x) => strip(x.q) === q.title);
    if (b && b.opts.length !== q.opts.length) throw new Error('refused: option count would change for "' + q.title + '" (old page ' + q.opts.length + ', board ' + b.opts.length + ')');
    const ids = q.opts.map((o, j) => (b && b.opts[j] && b.opts[j].k) || String.fromCharCode(97 + j));
    const rec = q.opts.findIndex((o) => o.rec);
    const out = { key: 'q' + (k + 1), group: topicOf(q.title, b && b.topic), label: String(q.short || q.title).slice(0, 40), question: q.title };
    if (q.hint) out.example = q.hint;
    if (rec >= 0) { out.pick = ids[rec]; if (b && b.why) out.pickWhy = strip(b.why).replace(/^./, (c) => c.toUpperCase()); }
    out.options = q.opts.map((o, j) => Object.assign({ id: ids[j], title: o.t }, splitLine(o.d)));
    return out;
  });
  return { title: old.title || 'Interview', readBack: { notDoing: ['Building it now: planning only, until you approve the plan'] }, questions };
}

// -> {issue, html, summary}; throws "refused: ..." when the answers would stop lining up
function rebuild(issue, from, ctx) {
  const read = (f) => fs.readFileSync(path.join(from, f), 'utf8');
  const file = path.join('interviews', String(issue), 'index.html');
  if (!fs.existsSync(path.join(from, file))) throw new Error('refused: no old page for #' + issue + ' (' + file + ')');
  const old = readOld(read(file));
  const board = JSON.parse(read('q.json')).filter((x) => Number(x.issue) === Number(issue));
  const html = interviewPage(toData(old, board), ctx);
  sameShape(old.q, builtQ(html));
  const map = fs.existsSync(path.join(from, 'ivmap.json')) ? JSON.parse(read('ivmap.json')) : {};
  return { issue: Number(issue), html, summary: { issue: Number(issue), questions: old.q.length, url: map[issue] || null } };
}

function main(argv) {
  const arg = (n) => { const i = argv.indexOf('--' + n); return i < 0 ? null : argv[i + 1]; };
  const issues = (arg('issues') || '').split(',').map((s) => s.trim()).filter(Boolean); const from = arg('from'); const out = arg('out');
  if (!issues.length || !from || !out) { process.stderr.write('usage: rebuild-interviews.js --issues 102[,86] --from <board folder>/ --out <dir>\n'); return 1; }
  try {
    const built = issues.map((n) => rebuild(n, from)); // all built and checked before any file is written
    for (const b of built) {
      fs.mkdirSync(path.join(out, String(b.issue)), { recursive: true });
      fs.writeFileSync(path.join(out, String(b.issue), 'index.html'), b.html);
      process.stdout.write(JSON.stringify(b.summary) + '\n');
    }
    return 0;
  } catch (e) { process.stderr.write(String(e.message || e) + '\n'); return 1; }
}

module.exports = { rebuild, sameShape, readOld, toData, topicOf };
if (require.main === module) process.exitCode = main(process.argv.slice(2));
