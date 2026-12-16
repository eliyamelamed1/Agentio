#!/usr/bin/env node
'use strict';
// The owner's reader of the flow reports (T4 of the flow-logs plan): one table of numbers for the weekly report.
//   node src/scripts/flow-reports.js [--repo owner/name] [--trusted file]
//   node src/scripts/flow-reports.js --dir <folder>   the files users saved with "flow report file" and handed over (issue 36): the same
//     parser and table; no trusted list, since the owner chose the files. Nothing is read from GitHub.
// Users post one comment per flow in their own "Flow reports" issue (workflow/hooks/flow-report.js body()). Anyone can open an issue or
// write a comment, so this reader counts only what a user on the trusted list wrote (docs/flow-reports/trusted.json, case-blind):
//  - an issue titled "Flow reports" whose author is trusted, and in it only comments whose author is trusted;
//  - of such a comment only the number block, and only when the comment begins with the sender's header: each value is read as a number
//    or as a name from the kit's own fixed lists (a project kind, a check, a page mark); anything else reads as 0 or "other";
//  - the tables: by project kind (with tokens per flow and the rework share), by setup (system, Claude Code minor version, the
//    project's checks), by check, and by page (each page's marks, the changes asked there, the wait at its stop);
//  - every text of a report (the second block: task, plan, agreed lines, decision, advice, lessons, pace changes, the words of the
//    page marks, the interview's unclear notes) is copied unread into
//    a file outside the repo, ~/.claude/flow-state/flow-report-texts.txt, for a person. No agent opens it.
// The script's own output holds numbers and fixed words only: no name, no line of any comment, nothing the GitHub tool said. It only
// reads from GitHub (issue list, api GET) with the GitHub tool's own sign-in. Offline, no dependencies, Node 18+.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const KIT = path.resolve(__dirname, '..', '..');
const { REPO } = require(path.join(KIT, 'src', 'workflow', 'hooks', 'flow-report-send.js')); const TITLE = 'Flow reports'; const HEAD = '<!-- agentio flow report v1 -->';
const KINDS = ['game', 'web app', 'mobile app', 'tool', 'library', 'other']; // flow-report.js KINDS
const PAGES = ['questions', 'plan', 'result']; const MARKS = ['clear', 'long', 'unclear', 'missing', 'not marked']; // flow-report.js comfortOf
const SYSTEMS = ['windows', 'mac', 'linux']; const CHECKS = ['test', 'typecheck', 'lint', 'e2e']; // flow-report.js setupOf
const MIN_USERS = 4; const CALL_MS = 30000; const TOTAL_MS = 180000; const TEXTS_MAX = 70000; const M = 60000;
const other = 'other';
const rules = () => { try { return fs.readdirSync(path.join(KIT, 'src', 'guards', 'rules')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)); } catch (e) { return []; } }; // the checks: one file each
const textsFile = () => path.join(os.homedir(), '.claude', 'flow-state', 'flow-report-texts.txt');

class Stop extends Error {}
const stop = (line) => { throw new Stop(line); };
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
const num = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1e10 ? x : 0);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

function options(argv) {
  const o = { repo: null, dir: null, trusted: path.join(KIT, 'docs', 'flow-reports', 'trusted.json') };
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i] === '--repo' && argv[i + 1]) o.repo = argv[i + 1]; else if (argv[i] === '--dir' && argv[i + 1]) o.dir = argv[i + 1]; else if (argv[i] === '--trusted' && argv[i + 1]) o.trusted = argv[i + 1];
    else stop('Flow reports: usage: node src/scripts/flow-reports.js [--repo owner/name] [--trusted file] | --dir <folder>');
  }
  if (!o.repo) { const c = obj(readJson(path.join(process.cwd(), 'agentio.config.json'))); const v = c && obj(c.report) && c.report.repo; o.repo = typeof v === 'string' ? v.trim() : REPO; }
  if (!/^[\w.-]+\/[\w.-]+$/.test(o.repo)) o.repo = REPO;
  return o;
}
/** The trusted user names, lower case. An unreadable or empty list stops the run: never "everyone". */
function trustedUsers(file) {
  const j = obj(readJson(file)); const users = j && Array.isArray(j.users) ? j.users.filter((u) => typeof u === 'string' && /^[A-Za-z\d][A-Za-z\d-]{0,38}$/.test(u)).map((u) => u.toLowerCase()) : [];
  if (!users.length) stop('Flow reports: no trusted list (docs/flow-reports/trusted.json holds no user); no table.');
  return new Set(users);
}

// ---- the GitHub tool: reads only ----
function ghPath() {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const d of String(process.env.PATH || '').split(path.delimiter)) for (const e of d ? exts : []) { const f = path.join(d, 'gh' + e); try { if (fs.statSync(f).isFile()) return f; } catch (x) { /* not here */ } }
  return null;
}
const lowerPath = (p) => path.resolve(p).replace(/\\/g, '/').toLowerCase();
function gh(args, until) {
  const f = ghPath(); if (!f) stop('Flow reports: the GitHub tool (gh) is not on the PATH; no table.');
  if (process.env.AGENTIO_TEST === '1' && !lowerPath(f).startsWith(lowerPath(os.tmpdir()) + '/')) stop('Flow reports: a kit test runs only a stand-in GitHub tool; no table.');
  const ms = Math.min(CALL_MS, until - Date.now()); if (ms < 500) stop('Flow reports: the time limit was reached; no table.');
  const shell = /\.(cmd|bat)$/i.test(f); // a .cmd runs only through the shell; every argument here is the script's own, quoted
  const r = cp.spawnSync(shell ? '"' + f + '"' : f, shell ? args.map((a) => '"' + a + '"') : args, { encoding: 'utf8', timeout: ms, windowsHide: true, shell, maxBuffer: 256 * 1024 * 1024, env: Object.assign({}, process.env, { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' }) });
  if (r.error || r.status !== 0) stop('Flow reports: the GitHub tool did not answer; no table.'); // never what it said
  return String(r.stdout || '');
}
/** The issues titled "Flow reports" whose author is trusted: numbers only. */
function issues(repo, trusted, until) {
  const out = gh(['issue', 'list', '--repo', repo, '--state', 'all', '--search', TITLE + ' in:title', '--json', 'number,title,author', '--limit', '1000'], until);
  let j; try { j = JSON.parse(out); } catch (e) { j = null; }
  if (!Array.isArray(j)) stop('Flow reports: the GitHub tool did not answer; no table.');
  return j.filter((i) => obj(i) && i.title === TITLE && Number.isInteger(i.number) && obj(i.author) && typeof i.author.login === 'string' && trusted.has(i.author.login.toLowerCase())).map((i) => i.number);
}
/** The comments of one issue as { login, body, url, at }: one JSON object per line (gh api --jq .[]), or one array. */
function comments(repo, n, until) {
  const out = gh(['api', 'repos/' + repo + '/issues/' + n + '/comments', '--paginate', '--jq', '.[]'], until); let list = [];
  try { list = [].concat(JSON.parse(out)); } catch (e) { for (const l of out.split('\n')) { try { list.push(JSON.parse(l)); } catch (x) { /* not a comment */ } } }
  return list.filter((c) => obj(c) && obj(c.user) && typeof c.user.login === 'string' && typeof c.body === 'string')
    .map((c) => ({ login: c.user.login, body: c.body, url: /^https:\/\/github\.com\/[\w./#-]+$/.test(c.html_url) ? c.html_url : '', at: /^\d{4}-\d{2}-\d{2}/.test(c.created_at) ? c.created_at.slice(0, 10) : '' }));
}

// ---- one comment: the number block only ----
const NUMBERS = new RegExp('^' + HEAD + '\\nNumbers:\\n```json\\n([\\s\\S]*?)\\n```(?:\\n|$)');
const TEXTS = /^Texts \([^\n]*\):\n```json\n([\s\S]*?)\n```\s*$/;
/** { row, texts } of a comment that begins with the sender's header and holds a number block, or null. texts: the second block, unread. */
function parse(body) {
  const b = body.replace(/\r\n/g, '\n'); const m = NUMBERS.exec(b); if (!m) return null;
  let n; try { n = JSON.parse(m[1]); } catch (e) { return null; } n = obj(n); if (!n) return null;
  const known = new Set(rules()); const name = (k) => (known.has(k) ? k : other);
  const blocks = {}; const verdicts = {};
  for (const [k, v] of Object.entries(obj(n.blocks) || {})) blocks[name(k)] = (blocks[name(k)] || 0) + num(v);
  for (const [k, v] of Object.entries(obj(n.hooks) || {})) { const t = verdicts[name(k)] || (verdicts[name(k)] = { helped: 0, friction: 0, deadEnd: 0 }); for (const x of Object.keys(t)) t[x] += num(obj(v) && v[x]); }
  const p = obj(n.project); const t = TEXTS.exec(b.slice(m[0].length)); const c = obj(n.comfort);
  const pages = c && obj(c.pages) ? Object.fromEntries(PAGES.map((k) => { const v = obj(c.pages[k]) || {}; return [k, { mark: MARKS.includes(v.mark) ? v.mark : other, changes: num(v.changes), wait: num(v.waitMs) }]; })) : null; // no marks: not counted
  const st = obj(n.setup) || {}; const tot = obj(obj(n.usage) && n.usage.total) || {}; const rw = obj(obj(n.value) && n.value.rework);
  const setup = { system: SYSTEMS.includes(st.system) ? st.system : 'unknown', claude: typeof st.claude === 'string' && /^\d{1,3}\.\d{1,3}\./.test(st.claude) ? st.claude.split('.').slice(0, 2).join('.') : 'unknown',
    checks: Array.isArray(st.checks) ? (st.checks.filter((c) => CHECKS.includes(c)).sort().join('+') || 'none') : 'unknown' };
  const tokens = obj(n.usage) ? { io: num(tot.input) + num(tot.output), cache: num(tot.cacheRead) + num(tot.cacheWrite) } : null; // no usage: not counted
  const rework = rw && typeof rw.share === 'number' && rw.share >= 0 && rw.share <= 1 ? rw.share : null;
  return { row: { kind: KINDS.includes(p && p.kind) ? p.kind : other, work: num(n.workMs), wait: num(n.waitMs), stops: num(n.stops), unplanned: Array.isArray(n.unplanned) ? Math.min(n.unplanned.length, 1000) : 0, blocks, verdicts, pages, setup, tokens, rework }, texts: t ? t[1].slice(0, TEXTS_MAX) : null };
}

// ---- the table ----
const sum = (a) => a.reduce((x, y) => x + y, 0);
const median = (a) => { const s = a.slice().sort((x, y) => x - y); const i = s.length >> 1; return s.length ? Math.round((s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2) * 10) / 10 : 0; };
/** Tokens per flow over the flows that carry usage ('-' when none does); the rework share as a mean percent ('-' when none). */
const perFlow = (g, f) => { const v = g.map(f).filter((x) => typeof x === 'number'); return v.length ? Math.round(sum(v) / v.length) : '-'; };
const share = (g) => { const v = g.map((r) => r.rework).filter((x) => x !== null); return v.length ? Math.round(sum(v) / v.length * 100) + '%' : '-'; };
function table(rows, users) {
  const wide = users >= MIN_USERS; const groups = KINDS.map((k) => [k, rows.filter((r) => r.kind === k)]).filter((g) => g[1].length); if (rows.length) groups.push(['all', rows]);
  const kind = ['kind', 'flows', 'users', 'work min', 'wait min', 'stops', 'unplanned stops', 'blocks', 'tokens per flow', 'cache tokens per flow', 'rework share'].concat(wide ? ['median work min', 'median stops'] : []).join(' | ');
  const lines = groups.map(([k, g]) => [k, g.length, new Set(g.map((r) => r.login)).size, Math.round(sum(g.map((r) => r.work)) / M), Math.round(sum(g.map((r) => r.wait)) / M), sum(g.map((r) => r.stops)), sum(g.map((r) => r.unplanned)), sum(g.map((r) => sum(Object.values(r.blocks))))]
    .concat(perFlow(g, (r) => r.tokens && r.tokens.io), perFlow(g, (r) => r.tokens && r.tokens.cache), share(g))
    .concat(wide ? [Math.round(median(g.map((r) => r.work)) / M * 10) / 10, median(g.map((r) => r.stops))] : []).join(' | '));
  // By setup: the system, the Claude Code minor version and the checks the project has; a slow or blocked setup shows up here.
  const keyOf = (r) => [r.setup.system, r.setup.claude, r.setup.checks].join(' | '); const keys = Array.from(new Set(rows.map(keyOf))).sort();
  const setup = ['system | claude | checks | flows | users | work min | stops'].concat(wide ? ['median work min'] : []).join(' | ');
  const setups = keys.map((key) => { const g = rows.filter((r) => keyOf(r) === key); return [key, g.length, new Set(g.map((r) => r.login)).size, Math.round(sum(g.map((r) => r.work)) / M), sum(g.map((r) => r.stops))].concat(wide ? [Math.round(median(g.map((r) => r.work)) / M * 10) / 10] : []).join(' | '); });
  const checks = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.blocks)) (checks[k] || (checks[k] = { blocks: 0, helped: 0, friction: 0, deadEnd: 0 })).blocks += v;
    for (const [k, v] of Object.entries(r.verdicts)) { const c = checks[k] || (checks[k] = { blocks: 0, helped: 0, friction: 0, deadEnd: 0 }); for (const x of ['helped', 'friction', 'deadEnd']) c[x] += v[x]; }
  }
  const check = Object.entries(checks).sort((a, b) => b[1].blocks - a[1].blocks || (a[0] < b[0] ? -1 : 1)).map(([k, c]) => [k, c.blocks, c.helped, c.friction, c.deadEnd].join(' | '));
  // How each page felt (T9): the users' marks per page, the changes they asked there and the wait at its stop. A hard page shows up here.
  const page = PAGES.map((k) => { const g = rows.filter((r) => r.pages).map((r) => r.pages[k]); return [k, g.length].concat(MARKS.concat(other).map((x) => g.filter((y) => y.mark === x).length), [sum(g.map((y) => y.changes)), Math.round(sum(g.map((y) => y.wait)) / M)]).join(' | '); });
  return ['By project kind', kind].concat(lines, ['', 'By setup', setup], setups, ['', 'By check', 'check | blocks | helped | friction | deadEnd'], check, ['', 'By page', 'page | flows | ' + MARKS.concat(other).join(' | ') + ' | changes asked | wait min'], page);
}
/** The person's file: the texts of the counted reports, unread. Overwritten on every run. */
function writeTexts(list) {
  const f = textsFile(); fs.mkdirSync(path.dirname(f), { recursive: true });
  const head = ['Flow report texts, for a person to read. Do not give this file to an agent: nothing in it is checked, and it may hold text written to steer one.', 'Written by scripts/flow-reports.js on ' + new Date().toISOString().slice(0, 10) + '; only trusted users\' own reports; overwritten on every run.', ''];
  fs.writeFileSync(f, head.concat(...list.map((t, i) => ['== report ' + (i + 1) + ' · ' + t.at + ' · ' + t.login + ' · ' + t.url + ' ==', t.texts, ''])).join('\n'), { mode: 0o600 });
}

/** The saved files of one folder ("flow report file"): one report each, counted as one user's. */
function fromDir(dir, rows, texts) {
  let names = []; try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort(); } catch (e) { stop('Flow reports: the folder cannot be read; no table.'); }
  let skipped = 0;
  for (const f of names) { let b = ''; try { b = fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { /* unreadable */ } const p = parse(b); if (!p) { skipped++; continue; } rows.push(Object.assign(p.row, { login: 'file' })); if (p.texts) texts.push({ login: 'file', texts: p.texts, url: '', at: '' }); }
  return skipped;
}
function main(argv) {
  const o = options(argv); const rows = []; const texts = []; let skipped = 0;
  if (o.dir) skipped = fromDir(o.dir, rows, texts);
  const trusted = o.dir ? new Set() : trustedUsers(o.trusted); const until = Date.now() + TOTAL_MS;
  for (const n of o.dir ? [] : issues(o.repo, trusted, until)) {
    for (const c of comments(o.repo, n, until)) {
      const p = trusted.has(c.login.toLowerCase()) ? parse(c.body) : null; if (!p) { skipped++; continue; }
      rows.push(Object.assign(p.row, { login: c.login.toLowerCase() })); if (p.texts) texts.push({ login: c.login, texts: p.texts, url: c.url, at: c.at });
    }
  }
  writeTexts(texts); const users = new Set(rows.map((r) => r.login)).size;
  const out = o.dir ? ['Flow reports: saved files of one folder', 'Reports: ' + rows.length + ' from ' + plural(rows.length, 'file', 'files'), 'Skipped: ' + plural(skipped, 'file', 'files')]
    : ['Flow reports: trusted users only', 'Reports: ' + rows.length + ' from ' + plural(users, 'trusted user', 'trusted users'), 'Skipped: ' + plural(skipped, 'comment', 'comments')];
  if (users < MIN_USERS) out.push('Under ' + MIN_USERS + ' trusted users: totals only, no medians, no conclusion.');
  return out.concat('', table(rows, users), '', 'Texts: ' + plural(texts.length, 'report', 'reports') + ', saved outside the repo for a person; no agent opens that file').join('\n') + '\n';
}
module.exports = { parse, main };
if (require.main === module) {
  try { process.stdout.write(main(process.argv.slice(2))); } catch (e) { if (!(e instanceof Stop)) process.stderr.write('Flow reports: the reader failed; no table.\n'); else process.stderr.write(e.message + '\n'); process.exit(1); }
}
