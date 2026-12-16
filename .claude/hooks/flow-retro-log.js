'use strict';
// The flow's retro, kept in the project (docs/decisions/0033). .flow/ is never committed, so lessons written only there are lost:
// when the flow records its decision, the engine copies .flow/RETRO.md to <retro dir>/<date>-<slug>.md and rebuilds the folder's
// index. The retro dir sits beside the decisions folder (docs/decisions -> docs/retro). A lesson line "- Issue: <title>" asks for a
// board issue; scripts/retro-issues.js opens it in Backlog and writes " (#N)" after the line.
const fs = require('fs'); const path = require('path');
const DEC = require('./flow-decisions');

const ENTRY = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const ISSUE = /^- Issue: (.+?)\s*$/;
const LINKED = /\(#\d+\)$/;

/** The retro folder, relative to the project: next to the decisions folder. */
function relDir(projectDir) {
  const parent = path.posix.dirname(DEC.relDir(projectDir));
  return parent === '.' ? 'retro' : parent + '/retro';
}

const firstLine = (text) => (String(text).split(/\r?\n/).find((l) => /^# /.test(l)) || '').slice(2).trim();

/** Every entry in the folder, newest first: { file, date, title, open } (open = Issue lines with no issue number yet). */
function list(dir) {
  let names = []; try { names = fs.readdirSync(dir); } catch (e) { return []; }
  return names.filter((f) => ENTRY.test(f)).sort().reverse().map((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    return { file: f, date: ENTRY.exec(f)[1], title: firstLine(text) || f, open: issueLines(text).filter((l) => !l.linked).length };
  });
}

/** The "- Issue: <title>" lines of an entry: { index, title, linked }. */
function issueLines(text) {
  return String(text).split(/\r?\n/).map((l, index) => { const m = ISSUE.exec(l); return m ? { index, title: m[1].replace(LINKED, '').trim(), linked: LINKED.test(m[1]) } : null; }).filter(Boolean);
}

function indexText(entries) {
  return '# Retro log\n\nOne entry per flow: its lessons, what it measured and what it left open. Written by the flow (`flow-state.js decision`); '
    + 'linked from the knowledge map (../README.md). A line `- Issue: <title>` is opened as a Backlog issue by `node src/scripts/retro-issues.js`.\n\n'
    + '| Date | Flow | Issues not opened |\n|---|---|---|\n'
    + entries.map((e) => '| ' + e.date + ' | [' + e.title.replace(/\|/g, '\\|') + '](' + e.file + ') | ' + (e.open || '') + ' |').join('\n') + '\n';
}

/** Writes the entry and the index. task: the flow's task line; decision: { file } or { none }. Returns { file, index } (relative). */
function write(projectDir, { task, type, date, retro, decision }) {
  const rel = relDir(projectDir); const dir = path.join(projectDir, rel); fs.mkdirSync(dir, { recursive: true });
  const base = date + '-' + DEC.slug(task || 'flow', 60, 'flow');
  let name = base; for (let i = 2; fs.existsSync(path.join(dir, name + '.md')); i++) name = base + '-' + i;
  const dec = decision && decision.file ? '[' + path.posix.basename(decision.file, '.md') + '](' + path.posix.relative(rel, decision.file) + ')'
    : 'none (' + String((decision && decision.none) || '').replace(/\s+/g, ' ').trim() + ')';
  const body = String(retro || '').replace(/^# .*\r?\n+/, '').trim();
  const text = '# ' + String(task || 'Flow').replace(/\s+/g, ' ').trim() + '\n\n- **Date:** ' + date + (type ? ' · **Type:** ' + type : '') + ' · **Decision:** ' + dec + '\n\n' + (body || '(no lessons)') + '\n';
  fs.writeFileSync(path.join(dir, name + '.md'), text);
  fs.writeFileSync(path.join(dir, 'INDEX.md'), indexText(list(dir)));
  return { file: rel + '/' + name + '.md', index: rel + '/INDEX.md' };
}

module.exports = { relDir, list, issueLines, indexText, write, ISSUE };
