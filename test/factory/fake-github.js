'use strict';
// A stand-in for GitHub (REST issues + GraphQL Projects v2), on localhost only, so no test ever reaches real GitHub.
//   in a test:      const fake = await require('./fake-github').start({ ... }); fake.port; fake.calls; fake.state; await fake.close()
//   as its own process (for the factory CLI):  node fake-github.js <calls file>   prints "port <n>"; one JSON line per request
// Options: first (first issue number, default 12), noProject (the token lacks the project right: GraphQL answers INSUFFICIENT_SCOPES),
// down (every request is dropped), boards (boards that exist at start: [{ title, options: [names] }]).
// GraphQL operations are told apart by the adapter's operation names: Board, CreateBoard, SetColumns, IssueNode, AddItem, SetColumn.
const http = require('http'); const fs = require('fs');

function start(opts) {
  const o = opts || {}; const calls = []; let seq = 100; const id = (p) => p + '_' + (seq += 1);
  const state = { issues: {}, projects: [], items: [] }; let next = o.first || 12;
  const options = (names) => names.map((name) => ({ id: id('opt'), name, color: 'GRAY', description: '' }));
  for (const b of o.boards || []) state.projects.push({ id: id('PVT'), title: b.title, field: { id: id('PVTSSF'), options: options(b.options) } });
  const field = (p) => ({ id: p.field.id, options: p.field.options });
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const json = body ? JSON.parse(body) : null;
      const call = { method: req.method, url: req.url, auth: req.headers.authorization || null, ua: req.headers['user-agent'] || null, body: json };
      calls.push(call); if (opts && opts.log) fs.appendFileSync(opts.log, JSON.stringify(call) + '\n');
      if (o.down) return req.socket.destroy();
      const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      let m;
      if (req.method === 'POST' && req.url === '/graphql') return send(200, graphql(json));
      if (req.method === 'POST' && (m = /^\/repos\/([\w.-]+)\/([\w.-]+)\/issues$/.exec(req.url))) {
        const n = next; next += 1;
        state.issues[n] = { number: n, node_id: 'I_' + n, title: json.title, body: json.body || '', state: 'open', state_reason: null, user: { login: 'agentio-user' }, comments: [] };
        return send(201, issueOut(state.issues[n], m[1], m[2]));
      }
      if ((m = /^\/repos\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)(\/comments)?(\?.*)?$/.exec(req.url))) {
        const issue = state.issues[m[3]]; if (!issue) return send(404, { message: 'Not Found' });
        if (m[4]) {
          if (req.method === 'POST') { const c = { user: { login: 'agentio-user' }, body: json.body, created_at: '2026-01-01T00:00:00Z' }; issue.comments.push(c); return send(201, c); }
          return send(200, issue.comments);
        }
        if (req.method === 'PATCH') { if (json.state) issue.state = json.state; if (json.state === 'closed') issue.state_reason = json.state_reason || 'completed'; if (json.state === 'open') issue.state_reason = 'reopened'; }
        return send(200, issueOut(issue, m[1], m[2]));
      }
      return send(404, { message: 'Not Found' });
    });
  });
  const issueOut = (i, owner, repo) => ({ number: i.number, node_id: i.node_id, title: i.title, body: i.body, state: i.state, state_reason: i.state_reason, user: i.user, html_url: 'http://localhost/' + owner + '/' + repo + '/issues/' + i.number });
  function graphql(j) {
    if (o.noProject) return { data: null, errors: [{ type: 'INSUFFICIENT_SCOPES', message: 'Your token has not been granted the required scopes to execute this query. The \'id\' field requires one of the following scopes: [\'read:project\'].' }] };
    const v = j.variables || {}; let p;
    switch (j.operationName) {
      case 'Board': return { data: { repository: { id: 'R_1', owner: { id: 'O_1' }, projectsV2: { nodes: state.projects.map((x) => ({ id: x.id, title: x.title, field: field(x) })) } } } };
      case 'CreateBoard': p = { id: id('PVT'), title: v.title, field: { id: id('PVTSSF'), options: options(['Todo', 'In Progress', 'Done']) } }; state.projects.push(p); return { data: { createProjectV2: { projectV2: { id: p.id, title: p.title, field: field(p) } } } };
      case 'SetColumns': p = state.projects.find((x) => x.field.id === v.fieldId); p.field.options = v.options.map((x) => ({ id: id('opt'), name: x.name, color: x.color, description: x.description })); return { data: { updateProjectV2Field: { projectV2Field: field(p) } } };
      case 'IssueNode': { const i = state.issues[v.number]; return { data: { repository: { issue: i ? { id: i.node_id, number: i.number } : null } } }; }
      case 'AddItem': { let it = state.items.find((x) => x.projectId === v.projectId && x.contentId === v.contentId); if (!it) { it = { id: id('PVTI'), projectId: v.projectId, contentId: v.contentId, optionId: null }; state.items.push(it); } return { data: { addProjectV2ItemById: { item: { id: it.id } } } }; }
      case 'SetColumn': { const it = state.items.find((x) => x.id === v.itemId); it.optionId = v.optionId; return { data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: it.id } } } }; }
      default: return { errors: [{ message: 'unknown operation ' + j.operationName }] };
    }
  }
  /** The column name an issue number sits in, on the first board that has it (or null). */
  const columnOf = (n) => { const it = state.items.find((x) => x.contentId === 'I_' + n); if (!it) return null; const p = state.projects.find((x) => x.id === it.projectId); const op = p.field.options.find((x) => x.id === it.optionId); return op ? op.name : null; };
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, calls, state, columnOf, close: () => new Promise((r) => { server.close(r); if (server.closeAllConnections) server.closeAllConnections(); }) })));
}
module.exports = { start };
if (require.main === module) {
  start({ log: process.argv[2] }).then((f) => { process.stdout.write('port ' + f.port + '\n'); process.on('SIGTERM', () => f.close().then(() => process.exit(0))); });
}
