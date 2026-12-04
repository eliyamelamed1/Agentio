'use strict';
// Glob and .gitignore matching for the hooks, without regular expressions. A pattern comes from a command line or a task list
// the agent wrote: a backtracking regex built from "a*a*a*...b" can take minutes, and a hook that times out lets the call through.
// segMatch is the classic two-pointer wildcard match: at most (pattern x text) steps, never exponential.
const fs = require('fs');

/** One path segment against one glob segment: * any run of non-slash characters, ? one character, [abc] [a-z] [!a] one character. */
function segMatch(pat, s, nocase) {
  if (nocase) { pat = pat.toLowerCase(); s = s.toLowerCase(); }
  const toks = [];
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i]; const end = c === '[' ? pat.indexOf(']', i + 2) : -1;
    if (c === '*') { if (toks[toks.length - 1] !== '*') toks.push('*'); } else if (c === '?') toks.push('?');
    else if (end > i) { toks.push({ cls: pat.slice(i + 1, end) }); i = end; } else toks.push(c);
  }
  const one = (t, ch) => t === '?' || (typeof t === 'object' ? inClass(t.cls, ch) : t === ch);
  let p = 0; let t = 0; let star = -1; let mark = 0;
  while (t < s.length) {
    if (p < toks.length && toks[p] === '*') { star = p++; mark = t; } else if (p < toks.length && one(toks[p], s[t])) { p++; t++; } else if (star >= 0) { p = star + 1; t = ++mark; } else return false;
  }
  while (toks[p] === '*') p++;
  return p === toks.length;
}
function inClass(cls, ch) {
  const neg = cls[0] === '!' || cls[0] === '^'; const body = neg ? cls.slice(1) : cls; let hit = false;
  for (let i = 0; i < body.length; i++) {
    if (body[i + 1] === '-' && i + 2 < body.length) { if (ch >= body[i] && ch <= body[i + 2]) hit = true; i += 2; } else if (body[i] === ch) hit = true;
  }
  return neg ? !hit : hit;
}
/** Pattern segments against path segments; "**" spans any number of segments. Memoized: (pattern x path) states at most. */
function segsMatch(ps, ss, nocase) {
  const memo = new Map();
  const go = (i, j) => {
    const k = i * (ss.length + 1) + j; if (memo.has(k)) return memo.get(k);
    let r;
    if (i === ps.length) r = j === ss.length;
    else if (ps[i] === '**') r = go(i + 1, j) || (j < ss.length && go(i, j + 1));
    else r = j < ss.length && segMatch(ps[i], ss[j], nocase) && go(i + 1, j + 1);
    memo.set(k, r); return r;
  };
  return go(0, 0);
}
const MAX_ALTS = 64;
/** {a,b} alternatives, expanded; null when there are more than MAX_ALTS of them. */
function braces(p) {
  const out = []; const todo = [p];
  while (todo.length) {
    const s = todo.pop(); const m = /\{([^{}]*,[^{}]*)\}/.exec(s);
    if (!m) { out.push(s); if (out.length > MAX_ALTS) return null; continue; }
    for (const alt of m[1].split(',')) { todo.push(s.slice(0, m.index) + alt + s.slice(m.index + m[0].length)); if (todo.length + out.length > MAX_ALTS) return null; }
  }
  return out;
}
const NOCASE = process.platform === 'win32';
/** A task glob against a path relative to the project: * one segment, ** any depth, {a,b} either; a plain path also covers everything under it. */
function globMatch(glob, rel) {
  const g = String(glob || '').replace(/\\/g, '/').replace(/^\.\//, '');
  const alts = braces(g) || [g]; const ss = String(rel).split('/');
  return alts.some((a) => {
    const plain = !/[*?[]/.test(a); const ps = a.replace(/\/+$/, '').split('/').filter((x, i) => x !== '' || i === 0);
    if (plain) return ss.length >= ps.length && ps.every((x, i) => (NOCASE ? x.toLowerCase() === ss[i].toLowerCase() : x === ss[i]));
    return segsMatch(ps, ss, NOCASE);
  });
}

// Build output and local-only files: never part of the source change, so writing or deleting them is allowed in every phase.
const LOCAL_DIRS = /^(node_modules|dist|build|\.cache|coverage|\.next|\.nuxt|\.turbo|\.parcel-cache|__pycache__|\.pytest_cache|\.venv)$/;
const LOCAL_FILES = /^\.env(\.local|\.[^.]+\.local)?$/;
const rulesCache = new Map();
/** The project's own .gitignore (root only), as rules; last match wins, "!" negates. */
function rules(dir) {
  if (rulesCache.has(dir)) return rulesCache.get(dir);
  let text = ''; try { text = fs.readFileSync(dir + '/.gitignore', 'utf8'); } catch (e) { /* none */ }
  const out = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/\s+$/, ''); if (!line || line[0] === '#') continue;
    const neg = line[0] === '!'; if (neg) line = line.slice(1);
    const dirOnly = /\/$/.test(line); line = line.replace(/\/+$/, '');
    const anchored = line.includes('/'); line = line.replace(/^\//, '');
    out.push({ neg, dirOnly, anchored, ps: (anchored ? line : '**/' + line).split('/') });
  }
  rulesCache.set(dir, out); return out;
}
/** Is the path (relative to dir) build output, a local-only file, or ignored by dir/.gitignore? A folder counts if it, or a parent, is. */
function localOnly(dir, rel) {
  const ss = String(rel).split('/'); if (!rel) return false;
  if (ss.some((s, i) => LOCAL_DIRS.test(s) && (i < ss.length - 1 || isDir(dir + '/' + rel) || !fs.existsSync(dir + '/' + rel))) || LOCAL_FILES.test(ss[ss.length - 1])) return true;
  let hit = false;
  for (let k = 1; k <= ss.length; k++) {
    const pre = ss.slice(0, k); const dirLike = k < ss.length || isDir(dir + '/' + rel);
    for (const r of rules(dir)) if ((!r.dirOnly || dirLike) && segsMatch(r.ps, pre, NOCASE)) hit = !r.neg;
    if (hit) return true;
  }
  return false;
}
function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } }

module.exports = { segMatch, segsMatch, globMatch, braces, localOnly, MAX_ALTS };
