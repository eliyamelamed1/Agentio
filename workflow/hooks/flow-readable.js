'use strict';
// Readable new code (issue 40, docs/decisions/0030). A line count per file rewards packing: several statements on one long line.
// The formatter (flow-format.js) fixes what a tool can at STATE verify; this file measures what is left, only on lines added or
// changed since a base commit, so old code is cleaned when a task touches it and never reformatted in bulk:
//   - a line longer than LINE_MAX characters,
//   - more than one statement on a line (a `;` with more code after it; a `for (;;)` header is one statement),
//   - a function longer than FUNCTION_MAX lines that holds an added line.
// JavaScript and TypeScript files only. The result is a list of notes: STATE verify writes them to .flow/VERIFY.md, the result
// page shows them, and they never turn a run red, in either way. `node flow-readable.js [base]` prints them (default HEAD).
const fs = require('fs');
const path = require('path');

const LINE_MAX = 140; // the width the kit's comments already wrap at
const FUNCTION_MAX = 40;
const CODE_FILE = /\.(?:[cm]?js|jsx|tsx?)$/;
const SKIPPED_DIR = /^(?:\.claude|\.flow|node_modules|vendor|dist|build|coverage)\//;
const NOTES_SHOWN = 60;

/** The diff's added line numbers per file: { file: Set(lineNumbers) }. */
function addedLines(diffText) {
  const added = {};
  let file = null;
  let next = 0;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line.startsWith('+++ b/') ? line.slice(6) : null;
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      next = Number(hunk[1]);
      continue;
    }
    if (file && line.startsWith('+')) {
      (added[file] = added[file] || new Set()).add(next);
      next += 1;
    }
  }
  return added;
}

/** Can a `/` at this point start a regular expression (and not divide)? */
function regexCanStart(code) {
  const before = code.replace(/\s+$/, '');
  return before === '' || /[(,=:[!&|?{};+\-*%<>~^]$/.test(before) || /\b(?:return|typeof|case|in|of)$/.test(before);
}

/** The text with every string, template, regex and comment body blanked to spaces; line breaks are kept. */
function blankLiterals(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const end = literalEnd(text, i, out);
    if (end === i) {
      out += text[i];
      i += 1;
      continue;
    }
    const isComment = text[i] === '/' && (text[i + 1] === '/' || text[i + 1] === '*');
    const kept = isComment ? '' : text[i];
    out += kept + text.slice(i + kept.length, end).replace(/[^\n]/g, ' ');
    i = end;
  }
  return out;
}

/** Where the literal or comment that starts at i ends (exclusive), or i when none starts there. */
function literalEnd(text, i, codeSoFar) {
  const two = text.slice(i, i + 2);
  if (two === '//') return endOf(text, '\n', i + 2, false);
  if (two === '/*') return endOf(text, '*/', i + 2, false) + 1;
  const quote = text[i];
  if (quote === '"' || quote === "'" || quote === '`') return endOf(text, quote, i + 1, true);
  if (quote === '/' && regexCanStart(codeSoFar)) return regexEnd(text, i + 1);
  return i;
}

/** The index after the closing mark, skipping escaped characters when escapes is true. */
function endOf(text, mark, from, escapes) {
  for (let i = from; i < text.length; i += 1) {
    if (escapes && text[i] === '\\') i += 1;
    else if (text.startsWith(mark, i)) return mark === '\n' ? i : i + 1;
  }
  return text.length;
}

/** The index after a regex literal's closing slash; a character class may hold a slash. */
function regexEnd(text, from) {
  let inClass = false;
  for (let i = from; i < text.length && text[i] !== '\n'; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === '[') inClass = true;
    else if (text[i] === ']') inClass = false;
    else if (text[i] === '/' && !inClass) return i + 1;
  }
  return from;
}

/** Does this blanked line hold more than one statement? */
function severalStatements(code) {
  const body = code.trim();
  if (/^for\s*\(/.test(body)) return false;
  return /;\s*[^\s;})\]]/.test(body);
}

const FUNCTION_START = [
  /\bfunction\b[\s\w$*]*\([^)]*\)\s*\{/,
  /=>\s*\{/,
  /^\s*(?:async\s+|static\s+|get\s+|set\s+)*(?!(?:if|for|while|switch|catch|with|return)\b)[\w$]+\s*\([^)]*\)\s*\{/,
];

/** Each function in the blanked lines: { start, end } as 1-based line numbers. */
function functions(lines) {
  const found = [];
  lines.forEach((line, index) => {
    const match = FUNCTION_START.map((re) => re.exec(line)).find(Boolean);
    if (!match) return;
    const open = match.index + match[0].length - 1;
    const end = closingLine(lines, index, open);
    if (end !== null) found.push({ start: index + 1, end: end + 1 });
  });
  return found;
}

/** The 0-based line of the brace that closes the one at lines[row][col], or null when it never closes. */
function closingLine(lines, row, col) {
  let depth = 0;
  for (let r = row; r < lines.length; r += 1) {
    const from = r === row ? col : 0;
    for (const ch of lines[r].slice(from)) {
      if (ch === '{') depth += 1;
      if (ch === '}') depth -= 1;
      if (depth === 0) return r;
    }
  }
  return null;
}

/** The notes for one file's text, given the added line numbers in it. */
function fileNotes(file, text, added) {
  const notes = [];
  const raw = text.split('\n');
  const blanked = blankLiterals(text).split('\n');
  for (const n of added) {
    const line = raw[n - 1] || '';
    if (line.length > LINE_MAX) notes.push(file + ':' + n + ': line is ' + line.length + ' characters (limit ' + LINE_MAX + ')');
    if (severalStatements(blanked[n - 1] || '')) notes.push(file + ':' + n + ': several statements on one line');
  }
  for (const f of functions(blanked)) {
    const length = f.end - f.start + 1;
    const touched = [...added].some((n) => n >= f.start && n <= f.end);
    if (touched && length > FUNCTION_MAX) {
      notes.push(file + ':' + f.start + ': function is ' + length + ' lines (limit ' + FUNCTION_MAX + ')');
    }
  }
  return notes;
}

/** The notes for every file in a changedLines() result, read from the files as they are now in dir. */
function notesFor(dir, added) {
  const notes = [];
  for (const file of Object.keys(added)) {
    let text;
    try {
      text = fs.readFileSync(path.join(dir, file), 'utf8');
    } catch (e) {
      continue;
    }
    notes.push(...fileNotes(file, text, added[file]));
  }
  return notes;
}

/** Every untracked file as an all-added diff, so a new file is measured too. */
function untrackedDiff(dir, git) {
  const r = git(dir, ['ls-files', '-o', '--exclude-standard', '-z', '--', '.']);
  if (r.status !== 0) return '';
  return r.stdout.split('\0').filter(Boolean).map((file) => {
    let count = 0;
    try {
      count = fs.readFileSync(path.join(dir, file), 'utf8').split('\n').length;
    } catch (e) {
      return '';
    }
    return '+++ b/' + file + '\n@@ -0,0 +1,' + count + ' @@\n' + '+\n'.repeat(count);
  }).join('');
}

/** The code files changed since base (a commit), with their added line numbers: { file: Set }. Throws when git cannot answer. */
function changedLines(dir, base) {
  const git = require('./flow-tree').git;
  const args = ['diff', '--unified=0', '--no-renames', '--relative', '--no-color', '--no-ext-diff', base, '--', '.'];
  const d = git(dir, args);
  if (d.status !== 0) throw new Error('git could not compare with ' + String(base).slice(0, 12));
  const added = addedLines(d.stdout + untrackedDiff(dir, git));
  for (const file of Object.keys(added)) {
    if (!CODE_FILE.test(file) || SKIPPED_DIR.test(file)) delete added[file];
  }
  return added;
}

/** The notes for the change since base (a commit). { notes } or { note } when git cannot answer. */
function check(dir, base) {
  try {
    return { notes: notesFor(dir, changedLines(dir, base)) };
  } catch (e) {
    return { note: 'readable code: not checked (' + e.message + ')' };
  }
}

/** The VERIFY.md section for a result of check(). */
function section(result) {
  const head = ['## Readable code: notes on new lines, not a failure'];
  if (result.note) return head.concat(result.note, '').join('\n');
  if (!result.notes.length) return head.concat('- none', '').join('\n');
  const shown = result.notes.slice(0, NOTES_SHOWN).map((n) => '- ' + n);
  const more = result.notes.length - shown.length;
  if (more > 0) shown.push('- … and ' + more + ' more');
  return head.concat(shown, '').join('\n');
}

/** The one line STATE verify prints. */
function summary(result) {
  if (result.note) return result.note;
  const n = result.notes.length;
  return 'readable code: ' + (n ? n + ' note' + (n > 1 ? 's' : '') + ' on new lines (see .flow/VERIFY.md)' : 'no notes');
}

module.exports = {
  LINE_MAX, FUNCTION_MAX, addedLines, blankLiterals, severalStatements, functions, fileNotes, changedLines, check, section, summary,
};

if (require.main === module) {
  const result = check(process.cwd(), process.argv[2] || 'HEAD');
  process.stdout.write((result.note || result.notes.join('\n') || 'no notes') + '\n');
}
