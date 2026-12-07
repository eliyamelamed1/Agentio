'use strict';
// GitHub: issues over REST, the board over GraphQL (Projects v2). Everything that names a repo comes from agentio.config.json "factory.tracker":
//   { "type": "github", "repo": "<owner>/<name>", "board": "Agentio flow", "tokenEnv": "GITHUB_TOKEN" }
// Sign-in: the environment variable tokenEnv (default GITHUB_TOKEN), else the login the `gh` command already has (`gh auth token`).
// The token is never read from or written to a file; a "token" key in the config is refused. apiUrl (default https://api.github.com) is
// https, or plain http only for localhost / 127.0.0.1; under a test run (AGENTIO_TEST set) it must be localhost, or nothing is sent.
// The board has a Status field whose options are the 7 columns of the flow. A token without the project right still gets the issue part:
// the board is skipped, with one line (deps.say) naming `gh auth refresh -s project`. A closed issue is never reopened by update().
const { spawnSync } = require('child_process');
const TIMEOUT_MS = 10000;
const COLUMNS = ['Interview', 'Plan', 'Approve plan', 'Build', 'Verify + Review', 'Approve result', 'Done'];
// The column a card status lands in when the caller gives none (the engine passes the column itself).
const STATUS_COLUMN = { intake: 'Interview', ready: 'Plan', building: 'Build', 'gate-b': 'Verify + Review', done: 'Done' };
const DEFAULT_API = 'https://api.github.com';
const SCOPE_LINE = 'GitHub board skipped: the token has no project right. Run: gh auth refresh -s project';
const LOCAL = /^(localhost|127\.0\.0\.1)$/i;

const OPT = 'options { id name color description }';
const STATUS = 'field(name: "Status") { ... on ProjectV2SingleSelectField { id ' + OPT + ' } }';
const QUERY = {
  Board: 'query Board($owner: String!, $name: String!, $title: String!) { repository(owner: $owner, name: $name) { id owner { id } projectsV2(first: 50, query: $title) { nodes { id title ' + STATUS + ' } } } }',
  CreateBoard: 'mutation CreateBoard($ownerId: ID!, $repositoryId: ID!, $title: String!) { createProjectV2(input: { ownerId: $ownerId, repositoryId: $repositoryId, title: $title }) { projectV2 { id title ' + STATUS + ' } } }',
  SetColumns: 'mutation SetColumns($fieldId: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) { updateProjectV2Field(input: { fieldId: $fieldId, singleSelectOptions: $options }) { projectV2Field { ... on ProjectV2SingleSelectField { id ' + OPT + ' } } } }',
  IssueNode: 'query IssueNode($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { issue(number: $number) { id number } } }',
  AddItem: 'mutation AddItem($projectId: ID!, $contentId: ID!) { addProjectV2ItemById(input: { projectId: $projectId, contentId: $contentId }) { item { id } } }',
  SetColumn: 'mutation SetColumn($projectId: ID!, $itemId: ID!, $fieldId: ID!, $optionId: String!) { updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $fieldId, value: { singleSelectOptionId: $optionId } }) { projectV2Item { id } } }',
};
const asOption = (o) => ({ name: o.name, color: o.color || 'GRAY', description: o.description || '' });

/** `gh auth token`: the login the machine already has. Never under a test run (a test must not read a real login). */
function ghToken(env) {
  if (env && env.AGENTIO_TEST) return null;
  try { const r = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8', timeout: 5000 }); return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : null; } catch (e) { return null; }
}

module.exports = function github(cfg, deps) {
  const env = deps.env || {}; const notes = [];
  const say = deps.say || ((l) => { notes.push(l); });
  const api = String(cfg.apiUrl || DEFAULT_API).replace(/\/+$/, ''); const tokenEnv = cfg.tokenEnv || 'GITHUB_TOKEN';
  const repoParts = /^([\w.-]+)\/([\w.-]+)$/.exec(String(cfg.repo || '')); const boardTitle = cfg.board || 'Agentio flow';
  const web = cfg.webUrl ? String(cfg.webUrl).replace(/\/+$/, '') : (api === DEFAULT_API ? 'https://github.com' : api);
  let board; // undefined: not looked up yet; null: skipped (no project right); else { id, fieldId, options: Map name -> id }

  /** Refuses before anything is sent: a bad host under a test run, plain http elsewhere, a token in the config, no sign-in. */
  function auth() {
    let u; try { u = new URL(api); } catch (e) { throw new Error('factory.tracker.apiUrl is not a URL'); }
    if (env.AGENTIO_TEST && !LOCAL.test(u.hostname)) throw new Error('AGENTIO_TEST is set: the github adapter calls only localhost, not ' + u.hostname + '. Nothing was sent.');
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && LOCAL.test(u.hostname))) throw new Error('factory.tracker.apiUrl must start with https:// (plain http only for localhost or 127.0.0.1)');
    if (cfg.token || cfg.apiToken || cfg.password) throw new Error('never put a token in agentio.config.json: set the environment variable ' + tokenEnv + ' (or sign in with gh auth login) and remove the key');
    if (!repoParts) throw new Error('factory.tracker needs repo as "owner/name"');
    const token = env[tokenEnv] || (deps.gh || (() => ghToken(env)))();
    if (!token) throw new Error('no GitHub sign-in: set the environment variable ' + tokenEnv + ' or run gh auth login');
    return token;
  }
  async function send(url, init, label) {
    const token = auth(); const opts = Object.assign({}, init || {});
    const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'agentio-factory', 'X-GitHub-Api-Version': '2022-11-28' };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opts.signal = AbortSignal.timeout(TIMEOUT_MS);
    const res = await deps.fetch(url, Object.assign(opts, { headers }));
    if (res.status < 200 || res.status > 299) { const e = new Error(label + ': HTTP ' + res.status); e.status = res.status; throw e; }
    return res.status === 204 ? null : res.json();
  }
  const rest = (p, init) => send(api + '/repos/' + repoParts[1] + '/' + repoParts[2] + p, init, p.replace(/\?.*/, ''));
  async function gql(op, variables) {
    let r;
    try { r = await send(api + '/graphql', { method: 'POST', body: JSON.stringify({ operationName: op, query: QUERY[op], variables }) }, 'graphql ' + op); } catch (e) { if (e.status === 403) e.scope = true; throw e; }
    if (r && r.errors && r.errors.length) {
      const e = new Error('graphql ' + op + ': ' + r.errors.map((x) => x.message).join('; ').slice(0, 200));
      e.scope = r.errors.some((x) => x.type === 'INSUFFICIENT_SCOPES' || /required scopes|not accessible by/i.test(x.message || '')); throw e;
    }
    return r.data;
  }
  const num = (key) => { const m = /^(?:github)?#?(\d+)$/i.exec(String(key || '').trim()); if (!m) throw new Error('"' + key + '" is not an issue number'); return Number(m[1]); };
  const readOptions = (f) => new Map(((f && f.options) || []).map((o) => [o.name, o.id]));

  /** The board and its Status field with all 7 columns: found by name, made once if missing, a missing column added. Null without the project right. */
  async function getBoard() {
    if (board !== undefined) return board;
    try {
      const d = await gql('Board', { owner: repoParts[1], name: repoParts[2], title: boardTitle });
      let p = d.repository.projectsV2.nodes.find((x) => x && x.title === boardTitle); let fresh = false;
      if (!p) { p = (await gql('CreateBoard', { ownerId: d.repository.owner.id, repositoryId: d.repository.id, title: boardTitle })).createProjectV2.projectV2; fresh = true; }
      let f = p.field; const have = new Set(f.options.map((o) => o.name)); const missing = COLUMNS.filter((c) => !have.has(c));
      if (fresh || missing.length) {
        const keep = fresh ? [] : f.options.map(asOption); // a board made here holds exactly the 7; an existing one keeps its own columns
        f = (await gql('SetColumns', { fieldId: f.id, options: keep.concat(COLUMNS.filter((c) => fresh || missing.includes(c)).map((name) => ({ name, color: 'GRAY', description: '' }))) })).updateProjectV2Field.projectV2Field;
      }
      board = { id: p.id, fieldId: f.id, options: readOptions(f) };
    } catch (e) { if (e.scope) { board = null; say(SCOPE_LINE); } else throw e; }
    return board;
  }
  /** Puts issue n on the board (idempotent) and sets its column. False when the board is skipped. */
  async function place(n, column) {
    if (COLUMNS.indexOf(column) < 0) throw new Error('"' + column + '" is not one of the 7 columns: ' + COLUMNS.join(', '));
    const b = await getBoard(); if (!b) return false;
    const issue = (await gql('IssueNode', { owner: repoParts[1], name: repoParts[2], number: n })).repository.issue; if (!issue) throw new Error('issue #' + n + ' not found');
    const item = (await gql('AddItem', { projectId: b.id, contentId: issue.id })).addProjectV2ItemById.item;
    await gql('SetColumn', { projectId: b.id, itemId: item.id, fieldId: b.fieldId, optionId: b.options.get(column) });
    return true;
  }
  const patch = (n, body) => rest('/issues/' + n, { method: 'PATCH', body: JSON.stringify(body) });
  /** Closes issue n with a reason unless it is closed already. */
  async function close(n, reason) { const i = await rest('/issues/' + n); if (i.state === 'closed') return false; await patch(n, { state: 'closed', state_reason: reason }); return true; }

  return {
    name: 'github',
    columns: COLUMNS.slice(),
    notes,
    async create(card) {
      const i = await rest('/issues', { method: 'POST', body: JSON.stringify({ title: String(card.meta.title || '').slice(0, 250), body: 'Card ' + card.meta.id + ', opened by the Agentio factory.' }) });
      const key = i && i.number ? String(i.number) : null; if (!key) return null;
      try { await place(i.number, 'Interview'); } catch (e) { say('GitHub issue #' + key + ' opened; the board step failed: ' + e.message + '. The next sync puts it on the board.'); }
      return key;
    },
    async update(card, change) {
      if (!card.meta.tracker) return null; const n = num(card.meta.tracker); const ch = change || {};
      const column = ch.column || STATUS_COLUMN[ch.status]; const closing = ch.status === 'done' ? 'completed' : ch.status === 'dropped' ? 'not_planned' : null;
      if (!column && !closing) return null;
      const parts = [];
      if (column && await place(n, column)) parts.push(column);
      if (closing && await close(n, closing)) parts.push(closing === 'completed' ? 'closed' : 'closed as not planned');
      return parts.length ? '#' + n + ': ' + parts.join(', ') : '#' + n + ': nothing to change';
    },
    /** Moves the issue to one of the 7 columns. */
    async move(card, column) { return this.update(card, { column }); },
    /** Opens a closed issue again. Only on a user's say; update() never does. */
    async reopen(card) { const n = num(card.meta.tracker); await patch(n, { state: 'open' }); return '#' + n + ': reopened'; },
    async comment(key, text) { await rest('/issues/' + num(key) + '/comments', { method: 'POST', body: JSON.stringify({ body: String(text) }) }); },
    /** The issue as text for the card: title, body, state and every comment with its author. */
    async read(key) {
      const n = num(key); const i = await rest('/issues/' + n); const cs = await rest('/issues/' + n + '/comments?per_page=100');
      return { number: i.number, title: i.title, body: i.body || '', state: i.state, stateReason: i.state_reason || null, author: i.user && i.user.login, url: i.html_url,
        comments: (cs || []).map((c) => ({ author: c.user && c.user.login, body: c.body || '', at: c.created_at })) };
    },
    link: (card) => (card.meta.tracker && repoParts ? web + '/' + repoParts[1] + '/' + repoParts[2] + '/issues/' + num(card.meta.tracker) : null),
  };
};
module.exports.COLUMNS = COLUMNS;
