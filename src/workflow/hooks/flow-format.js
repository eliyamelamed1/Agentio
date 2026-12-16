'use strict';
// Formats new code at STATE verify (issue 40, docs/decisions/0030), so a long packed line is fixed by a tool, not by a rule.
// Only code files changed since the flow opened (flow-readable.js changedLines), never test files (a locked test is sealed)
// and never a file the flow did not touch.
//   - The project's own formatter when agentio.config.json has commands.format, with {files} for the changed files
//     (for example "npx prettier --write {files}"); it formats those files whole.
//   - Else the kit's own, with no dependency: on the added lines only, one statement per line, a full-line `//` comment
//     over the limit wrapped, trailing spaces dropped. A long line of code it cannot split safely is left as a note.
// Never a failure: what went wrong is one line, and the checks run on whatever is there.
const fs = require('fs');
const path = require('path');
const R = require('./flow-readable');

const FORMAT_SEC = 120;

/** Split points of a blanked line: the index after each `;` at bracket depth 0 that has more code after it. */
function splitPoints(blanked) {
  const points = [];
  let depth = 0;
  for (let i = 0; i < blanked.length; i += 1) {
    const ch = blanked[i];
    if ('([{'.includes(ch)) depth += 1;
    if (')]}'.includes(ch)) depth -= 1;
    if (ch !== ';' || depth !== 0) continue;
    if (/^\s*[^\s;})\]]/.test(blanked.slice(i + 1))) points.push(i + 1);
  }
  return points;
}

/** One line as several: one statement each, at the line's own indent. */
function splitLine(line, blanked) {
  const indent = /^\s*/.exec(line)[0];
  const points = splitPoints(blanked);
  if (!points.length) return [line];
  const cuts = [0].concat(points, line.length);
  const parts = cuts.slice(0, -1).map((from, i) => line.slice(from, cuts[i + 1]).trim());
  return parts.filter(Boolean).map((part) => indent + part);
}

/** A full-line `//` comment over the limit as several comment lines, words kept whole. */
function wrapComment(line) {
  const match = /^(\s*\/\/\s?)(.*)$/.exec(line);
  if (!match || line.length <= R.LINE_MAX) return [line];
  const lead = match[1];
  const room = R.LINE_MAX - lead.length;
  const out = [];
  let current = '';
  for (const word of match[2].split(/\s+/).filter(Boolean)) {
    if (current && current.length + 1 + word.length > room) {
      out.push(lead + current);
      current = word;
    } else {
      current = current ? current + ' ' + word : word;
    }
  }
  if (current) out.push(lead + current);
  return out;
}

/** The text with its added lines formatted; { text, changed } where changed counts the lines rewritten. */
function formatText(text, added) {
  const lines = text.split('\n');
  const blanked = R.blankLiterals(text).split('\n');
  let changed = 0;
  for (const n of [...added].sort((a, b) => b - a)) {
    const line = lines[n - 1];
    if (line === undefined) continue;
    const trimmed = line.replace(/[ \t]+$/, '');
    const isComment = /^\s*\/\//.test(trimmed) && blanked[n - 1].trim() === '';
    const next = isComment ? wrapComment(trimmed) : splitLine(trimmed, blanked[n - 1].slice(0, trimmed.length));
    if (next.length === 1 && next[0] === line) continue;
    lines.splice(n - 1, 1, ...next);
    changed += 1;
  }
  return { text: lines.join('\n'), changed };
}

/** The changed code files the formatter may touch: not test files, not generated or vendored ones. */
function formattable(dir, base) {
  const isTest = require('./flow-lib').isTestFile;
  const added = R.changedLines(dir, base);
  for (const file of Object.keys(added)) {
    if (isTest(file)) delete added[file];
  }
  return added;
}

/** Runs the project's commands.format on the files; one line said. */
function runProjectFormatter(dir, cmd, files) {
  const L = require('./flow-lib');
  const quoted = files.filter((f) => !/["$`\\\r\n]/.test(f)).map((f) => '"' + f + '"').join(' ');
  const r = L.run(cmd.replace('{files}', () => quoted), dir, FORMAT_SEC);
  if (r.ok) return 'format: ' + files.length + ' changed file' + (files.length > 1 ? 's' : '') + ' formatted (' + cmd + ')';
  return 'format: the project formatter failed, the code was checked as it is: ' + L.tail(r.out, 1).slice(0, 200);
}

/** Formats this flow's changed code. Returns the one line STATE verify prints; never throws. */
function format(dir, state) {
  if (!state || !state.openedAt) return 'format: not run (no commit to compare with)';
  try {
    const added = formattable(dir, state.openedAt);
    const files = Object.keys(added);
    if (!files.length) return 'format: no changed code file';
    const cmd = require('./flow-lib').readConfig(dir).format;
    if (cmd) return runProjectFormatter(dir, cmd, files);
    let lines = 0;
    for (const file of files) {
      const full = path.join(dir, file);
      const result = formatText(fs.readFileSync(full, 'utf8'), added[file]);
      if (result.changed) fs.writeFileSync(full, result.text);
      lines += result.changed;
    }
    return 'format: ' + (lines ? lines + ' new line' + (lines > 1 ? 's' : '') + ' rewritten' : 'nothing to change');
  } catch (e) {
    return 'format: not run (' + e.message + ')';
  }
}

module.exports = { splitPoints, splitLine, wrapComment, formatText, format };
