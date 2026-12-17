#!/usr/bin/env node
'use strict';
// The project board, made by code so it always looks the same (guide: src/guides/board).
//   node src/scripts/board.js data [--state f.json]            print the board data {cols, items, updatedAt} from the GitHub issues
//   node src/scripts/board.js build [--out dir] [--state f.json] write the board page (index.html) with that data in it
//   node src/scripts/board.js task --title T --type Feature --why W --what X [--column Backlog|Todo] [--feature slug --part 1/2] [--session URL] [--dry]
//                                                              create the issue with the right labels and body
// --state is a JSON file {"wait": {"86": "approve plan"}, "run": {"104": {"name": "..."}}}: what only the session knows.
// GitHub access is the `gh` CLI (REST). Node 18+, no dependencies.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');

const COLS = ['Backlog', 'Todo', 'Task enrichment', 'Approved (task)', 'In progress', 'Approved (Result)', 'Staging', 'Production'];
const TYPES = ['Bug', 'Design', 'Docs', 'Feature', 'Process', 'Research', 'Setup'];
const WAITS = ['answer interview', 'approve plan', 'approve look', 'approve result', 'browser handoff'];
const WAIT_COLS = ['Task enrichment', 'In progress', 'Approved (Result)', 'Staging'];   // In progress: a build that stopped for the owner (a look to approve, words to give)
const NEW_COLS = ['Backlog', 'Todo'];   // a new task starts here; the owner alone approves into 'Approved (task)'
const PAGES = path.join(__dirname, '..', '..', 'docs', 'design', 'pages'); const STAGE_PAGES = ['eval-questions.html', 'eval-plan.html', 'result.html', 'build.html'];
const TEMPLATE = path.join(__dirname, '..', '..', 'docs', 'design', 'board', 'index.html');

/** The newest stage written in an issue's comments ({body, html_url}[], oldest first): '## Enriched plan' is the plan, '## Enrichment' the interview. */
function stageOf(comments) {
  let r = null;
  for (const c of comments || []) {
    const h = String(c.body || '').trimStart();
    if (/^## Enriched plan/i.test(h)) r = { stage: 'plan', stageUrl: c.html_url };
    else if (/^## Enrichment/i.test(h)) r = { stage: 'interview', stageUrl: c.html_url };
  }
  return r;
}
const STAGE_WAIT = { plan: 'approve plan', interview: 'answer interview' };   // in Task enrichment the owner acts on the newest stage

// The pointers block on top of a board issue (<!-- task-links --> ... <!-- /task-links -->, or to its </details>) is for agents, never card text.
function stripAttribution(s) { return String(s || '').replace(/\r/g, '').replace(/<!-- task-links -->[\s\S]*?<!-- \/task-links -->\s*|<!-- task-links -->[\s\S]*?<\/details>\s*/, '').replace(/\n?\s*(🤖 Generated with.*|https:\/\/claude\.ai\/code\/\S+)\s*$/g, '').trim(); }

/** The cards from GitHub issues ({number, title, state, body, labels[]}). One column from the labels, one type, the rest are tags. */
function deriveItems(issues, state = {}, comments = {}) {
  const wait = state.wait || {}; const run = state.run || {}; const items = [];
  for (const i of issues) {
    if (i.pull_request) continue;
    const l = (i.labels || []).map((x) => (typeof x === 'string' ? x : x.name));
    let c = null; for (const k of [...COLS].reverse()) if (l.includes(k)) { c = k; break; }
    if (!c && l.some((x) => x.startsWith('Task enrichment'))) c = 'Task enrichment';
    if (!c || (i.state === 'closed' && c !== 'Staging')) continue;   // a closed issue is merged work: it shows in Staging (0045)
    const closed = i.state === 'closed';
    const ty = (l.find((x) => x.startsWith('type: ')) || '').slice(6) || null;
    const tags = l.filter((x) => !COLS.includes(x) && !x.startsWith('Task enrichment') && !x.startsWith('type: '));
    const body = stripAttribution(i.body);
    const it = { n: i.number, t: i.title, c, type: ty, tags, d: body.slice(0, 500) + (body.length > 500 ? '…' : '') };
    const st = c === 'In progress' ? { stage: 'build' } : stageOf(comments[i.number]);
    if (st) Object.assign(it, st);   // a card being built opens its build page (a local page: no GitHub link)
    const w = wait[i.number] || (c === 'Task enrichment' && st && !run[i.number] ? STAGE_WAIT[st.stage] : null);   // a card Claude is working on does not wait for the owner
    if (w && WAITS.includes(w) && WAIT_COLS.includes(c)) it.wait = w;   // waiting only where the owner acts
    if (run[i.number]) it.run = run[i.number];
    if (closed) it.closed = true;
    items.push(it);
  }
  // Staging keeps every open card and only the 6 newest closed ones, so the column stays readable.
  const done = items.filter((x) => x.closed).sort((a, b) => b.n - a.n).slice(0, 6).map((x) => x.n);
  return items.filter((x) => !x.closed || done.includes(x.n)).map((x) => { delete x.closed; return x; }).sort((a, b) => b.n - a.n);
}

function boardData(issues, state, now = Date.now(), comments = {}, repoName = '') { return { repo: repoName, cols: COLS, items: deriveItems(issues, state, comments), updatedAt: now }; }

/** The page: the template with the data in it. */
function buildPage(template, data) {
  if (!template.includes('__DATA__')) throw new Error('the board template has no __DATA__ place');
  return template.replace('__DATA__', () => JSON.stringify(data).replace(/</g, '\\u003c'));
}

/** What a new task is: title, labels and body, or a refusal. */
function taskIssue(o) {
  const title = String(o.title || '').trim(); if (!title) throw new Error('a task needs a title');
  if (!TYPES.includes(o.type)) throw new Error('type must be one of: ' + TYPES.join(', '));
  const column = o.column || 'Backlog'; if (!NEW_COLS.includes(column)) throw new Error('a new task starts in Backlog or Todo; only the owner approves a task');
  if (!String(o.why || '').trim() || !String(o.what || '').trim()) throw new Error('a task needs --why and --what');
  const labels = [column, 'type: ' + o.type];
  let t = title;
  if (o.feature) {
    if (!/^[a-z0-9-]+$/.test(o.feature)) throw new Error('feature is a lowercase slug');
    labels.push('feature: ' + o.feature);
    const m = /^(\d+)\/(\d+)$/.exec(o.part || ''); if (!m) throw new Error('a feature part is N/M, for example 1/2');
    if (!/part \d+ of \d+/i.test(t)) t += ' · part ' + m[1] + ' of ' + m[2];
  }
  const body = '## Why\n' + o.why.trim() + '\n\n## What\n' + o.what.trim() + '\n\n---\n🤖 Generated with [Claude Code](https://claude.com/claude-code)' + (o.session ? '\n\n' + o.session : '') + '\n';
  return { title: t, labels, body };
}

function repo() { return process.env.AGENTIO_REPO || cp.execFileSync('git', ['config', 'remote.origin.url'], { encoding: 'utf8' }).trim().replace(/^.*github\.com[:/]/, '').replace(/\.git$/, ''); }
function gh(args, input) { return cp.execFileSync('gh', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 }); }
function fetchIssues() { return JSON.parse(gh(['api', '--paginate', '--slurp', 'repos/' + repo() + '/issues?state=all&per_page=100'])).flat(); }
/** Comments of the cards where a stage can exist (not Backlog, Todo, Production), by issue number. */
function fetchComments(issues) {
  const out = {}; const r = repo();
  for (const i of issues) {
    if (i.pull_request) continue; const l = (i.labels || []).map((x) => x.name);
    if (!l.some((x) => ['Task enrichment', 'Approved (task)', 'In progress'].some((c) => x.startsWith(c)))) continue;
    out[i.number] = JSON.parse(gh(['api', '--paginate', '--slurp', 'repos/' + r + '/issues/' + i.number + '/comments?per_page=100'])).flat().map((c) => ({ body: c.body, html_url: c.html_url }));
  }
  return out;
}
function readState(f) { return f ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; }

module.exports = { stageOf, COLS, TYPES, WAITS, deriveItems, boardData, buildPage, taskIssue };

if (require.main === module) {
  const a = process.argv.slice(2); const cmd = a[0]; const opt = {};
  for (let i = 1; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); opt[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
  try {
    if (cmd === 'data') { const is = fetchIssues(); console.log(JSON.stringify(boardData(is, readState(opt.state), Date.now(), fetchComments(is), repo()))); }
    else if (cmd === 'build') {
      const out = path.resolve(opt.out || '.'); fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, 'index.html'), (() => { const is = fetchIssues(); return buildPage(fs.readFileSync(TEMPLATE, 'utf8'), boardData(is, readState(opt.state), Date.now(), fetchComments(is), repo())); })());
      const pg = path.join(out, 'pages'); fs.mkdirSync(pg, { recursive: true });   // the pages a card opens: the kit's own stage pages and the task page
      for (const f of STAGE_PAGES) fs.copyFileSync(path.join(PAGES, f), path.join(pg, f));
      fs.copyFileSync(path.join(path.dirname(TEMPLATE), 'task.html'), path.join(pg, 'task.html'));
      console.log('board written to ' + out + ' (index.html and pages/)');
    } else if (cmd === 'task') {
      const t = taskIssue(opt);
      if (opt.dry) console.log(JSON.stringify(t, null, 2));
      else { const r = JSON.parse(gh(['api', '-X', 'POST', 'repos/' + repo() + '/issues', '--input', '-'], JSON.stringify({ title: t.title, body: t.body, labels: t.labels }))); console.log('#' + r.number + ' ' + r.html_url); }
    } else { console.error('usage: board.js data|build|task (see the top of this file)'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
