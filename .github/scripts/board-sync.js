'use strict';
// Keeps the GitHub Project board in step with the issue labels. A label named exactly like a board column (the project's Status
// options: Backlog, Todo, In progress ...) puts the issue in that column, and the other column labels come off, so an issue
// carries one. An issue with no column label is left where it is. Run by .github/workflows/board.yml:
//   on an issue event: that issue; by hand (workflow_dispatch): every issue of the repo with a column label.
// A closed issue follows how it closed: done (completed) goes to DONE_COLUMN unless it already sits in a column at or after it;
// closed as not planned comes off the board.
// Env: GITHUB_TOKEN (the run's token: reads issues, removes labels), PROJECT_TOKEN (a token of the board's owner with the
// "project" scope: a run's own token cannot reach a user's project), PROJECT_OWNER, PROJECT_NUMBER, STATUS_FIELD (default Status),
// GITHUB_REPOSITORY, GITHUB_EVENT_NAME, GITHUB_EVENT_PATH.
const fs = require('fs');

const API = 'https://api.github.com';

/** The board's columns (Project 5's Status options), in board order: the one list. A label counts only when it is one of these,
 *  word for word. src/workflow/skills/flow/BOARD.md must use these names (test/board-sync.test.js), and a run whose board has other
 *  columns fails and names them, so a renamed column never makes the sync skip labels in silence. */
const COLUMNS = ['Backlog', 'Todo', 'Task enrichment (interview + plan)', 'Approved (task)', 'In progress', 'Approved (Result)',
  'Staging', 'Production'];

/** null when the board's column names are exactly COLUMNS; else what differs, in words. */
function columnDiff(names) {
  const missing = COLUMNS.filter((c) => !names.includes(c));
  const extra = names.filter((n) => !COLUMNS.includes(n));
  if (!missing.length && !extra.length) {
    if (names.join('|') === COLUMNS.join('|')) return null;
    return 'the board column order differs from COLUMNS in .github/scripts/board-sync.js: the board has ' + names.join(' → ') +
      '. Make the board, the list and BOARD.md use the same order.';
  }
  return 'the board columns differ from COLUMNS in .github/scripts/board-sync.js' +
    (missing.length ? '; missing on the board: ' + missing.join(', ') : '') +
    (extra.length ? '; not in the list: ' + extra.join(', ') : '') + '. Make the board, the list and BOARD.md use the same names.';
}

/** The column an issue goes to: the label just added when it names a column, else its only column label; null when it has none or
 *  several (nothing moves). drop: the other column labels, to take off. names: the column names (the Status options). */
const DONE_COLUMN = 'Approved (Result)';

/** What a closed issue needs: 'remove' (not planned), the done column to label it with, or null (open, or already done).
 *  names: the columns in board order; a label at or after DONE_COLUMN counts as done. */
function closedMove(issue, labels, names) {
  if (issue.state !== 'closed') return null;
  if (issue.state_reason === 'not_planned') return 'remove';
  const at = names.indexOf(DONE_COLUMN);
  if (at < 0) return null;
  return labels.some((l) => names.indexOf(l) >= at) ? null : DONE_COLUMN;
}

function pick(labels, names, added) {
  const cols = labels.filter((l) => names.includes(l));
  const to = added && names.includes(added) ? added : cols.length === 1 ? cols[0] : null;
  return { to, drop: to ? cols.filter((l) => l !== to) : [] };
}

async function call(url, token, opts) {
  const r = await fetch(url, Object.assign({}, opts, { headers: { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json', 'user-agent': 'board-sync' } }));
  const text = await r.text(); const body = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(url + ': HTTP ' + r.status + ' ' + (body && body.message ? body.message : ''));
  return body;
}
async function gql(token, query, variables) {
  const r = await call(API + '/graphql', token, { method: 'POST', body: JSON.stringify({ query, variables }) });
  if (r.errors && r.errors.length) throw new Error('GraphQL: ' + r.errors.map((e) => e.message).join('; '));
  return r.data;
}

/** The project's id, its Status field's id and options ({ name: id }), for a user's or an organisation's project. */
async function board(token, owner, number, field) {
  const part = 'projectV2(number: $n) { id field(name: $f) { ... on ProjectV2SingleSelectField { id options { id name } } } }';
  for (const kind of ['user', 'organization']) {
    let d; try { d = await gql(token, 'query($o: String!, $n: Int!, $f: String!) { ' + kind + '(login: $o) { ' + part + ' } }', { o: owner, n: number, f: field }); } catch (e) { if (kind === 'user') continue; throw e; }
    const p = d && d[kind] && d[kind].projectV2;
    if (!p) continue;
    if (!p.field) throw new Error('the project has no single-select field named "' + field + '"');
    return { id: p.id, field: p.field.id, options: Object.fromEntries(p.field.options.map((o) => [o.name, o.id])) };
  }
  throw new Error('project ' + owner + '/' + number + ' not found, or PROJECT_TOKEN cannot read it');
}

async function place(b, token, issue, column) {
  const add = await gql(token, 'mutation($p: ID!, $c: ID!) { addProjectV2ItemById(input: { projectId: $p, contentId: $c }) { item { id } } }', { p: b.id, c: issue.node_id });
  const item = add.addProjectV2ItemById.item.id;
  await gql(token, 'mutation($p: ID!, $i: ID!, $f: ID!, $v: String!) { updateProjectV2ItemFieldValue(input: { projectId: $p, itemId: $i, fieldId: $f, value: { singleSelectOptionId: $v } }) { projectV2Item { id } } }',
    { p: b.id, i: item, f: b.field, v: b.options[column] });
}

async function unplace(b, token, issue) {
  const add = await gql(token, 'mutation($p: ID!, $c: ID!) { addProjectV2ItemById(input: { projectId: $p, contentId: $c }) { item { id } } }', { p: b.id, c: issue.node_id });
  await gql(token, 'mutation($p: ID!, $i: ID!) { deleteProjectV2Item(input: { projectId: $p, itemId: $i }) { deletedItemId } }', { p: b.id, i: add.addProjectV2ItemById.item.id });
}

async function one(b, env, issue, added) {
  let labels = (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  const closed = closedMove(issue, labels, Object.keys(b.options));
  if (closed === 'remove') { await unplace(b, env.PROJECT_TOKEN, issue); return '#' + issue.number + ': closed as not planned, off the board'; }
  if (closed) {
    await call(API + '/repos/' + env.GITHUB_REPOSITORY + '/issues/' + issue.number + '/labels', env.GITHUB_TOKEN, { method: 'POST', body: JSON.stringify({ labels: [closed] }) });
    labels = labels.concat(closed); added = closed;
  }
  const { to, drop } = pick(labels, Object.keys(b.options), added);
  if (!to) return '#' + issue.number + ': ' + (labels.some((l) => b.options[l]) ? 'several column labels, nothing moved' : 'no column label, left where it is');
  for (const l of drop) await call(API + '/repos/' + env.GITHUB_REPOSITORY + '/issues/' + issue.number + '/labels/' + encodeURIComponent(l), env.GITHUB_TOKEN, { method: 'DELETE' }).catch(() => null);
  await place(b, env.PROJECT_TOKEN, issue, to);
  return '#' + issue.number + ' → ' + to + (drop.length ? ' (took off: ' + drop.join(', ') + ')' : '');
}

async function main(env) {
  if (!env.PROJECT_TOKEN) { console.log('board-sync: no PROJECT_TOKEN secret, so the board is not touched. Add one (a token with the "project" scope) to turn this on.'); return 0; }
  const b = await board(env.PROJECT_TOKEN, env.PROJECT_OWNER, Number(env.PROJECT_NUMBER), env.STATUS_FIELD || 'Status');
  const diff = columnDiff(Object.keys(b.options));
  if (diff) throw new Error(diff);
  const ev = env.GITHUB_EVENT_PATH ? JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : {};
  const out = [];
  if (ev.issue) {
    if (ev.issue.pull_request) return 0; // only issues are on the board
    if (ev.action === 'unlabeled') return 0; // taking a label off never moves a card
    out.push(await one(b, env, ev.issue, ev.action === 'labeled' && ev.label ? ev.label.name : null));
  } else {
    for (let page = 1; page < 50; page++) {
      const list = await call(API + '/repos/' + env.GITHUB_REPOSITORY + '/issues?state=all&per_page=100&page=' + page, env.GITHUB_TOKEN);
      for (const i of list.filter((x) => !x.pull_request)) out.push(await one(b, env, i, null));
      if (list.length < 100) break;
    }
  }
  console.log(out.join('\n'));
  return 0;
}

module.exports = { pick, closedMove, COLUMNS, columnDiff };
if (require.main === module) main(process.env).then((c) => process.exit(c), (e) => { console.error('board-sync: ' + e.message); process.exit(1); });
