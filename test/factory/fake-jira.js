'use strict';
// A stand-in for the Jira REST API, run as its own process so a test can drive the factory CLI with spawnSync while this answers.
//   node fake-jira.js <calls file>    prints "port <n>" once listening; appends one JSON line per request to <calls file>
// Answers what the jira adapter uses: create an issue (summary and description kept), read its status or the whole ticket (summary,
// description, status with its category), list and post transitions.
//   node fake-jira.js <calls file> '{"first":12,"locked":true}'   first: the number of the first ticket made (default 1);
//   locked: no transition leaves a status whose category is done (a workflow that cannot reopen).
const http = require('http'); const fs = require('fs');
const log = process.argv[2];
const NAMES = { 11: 'To Do', 21: 'In Progress', 31: 'In Review', 41: 'Done', 51: 'Resolved' };
const CATEGORY = { 'To Do': 'new', 'In Progress': 'indeterminate', 'In Review': 'indeterminate', Done: 'done', Resolved: 'done' }; // Jira's statusCategory.key per status
const opts = process.argv[3] ? JSON.parse(process.argv[3]) : {};
let n = (opts.first || 1) - 1; const status = {}; const issues = {};
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => { body += c; });
  req.on('end', () => {
    fs.appendFileSync(log, JSON.stringify({ method: req.method, url: req.url, auth: req.headers.authorization || null, body: body ? JSON.parse(body) : null }) + '\n');
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(obj === null ? '' : JSON.stringify(obj)); };
    let m;
    if (req.method === 'POST' && req.url === '/rest/api/3/issue') { n += 1; const key = 'PROJ-' + n; const f = JSON.parse(body).fields || {}; status[key] = 'To Do'; issues[key] = { summary: f.summary, description: f.description || null }; return send(201, { key }); }
    if ((m = /^\/rest\/api\/3\/issue\/([\w-]+)\?fields=status$/.exec(req.url))) return send(200, { fields: { status: { name: status[m[1]] || 'To Do' } } });
    if (req.method === 'GET' && (m = /^\/rest\/api\/3\/issue\/([\w-]+)\?fields=\w+(,\w+)+$/.exec(req.url))) { // the whole ticket: summary, description, status
      const i = issues[m[1]]; if (!i) return send(404, { errorMessages: ['Issue does not exist'] });
      return send(200, { key: m[1], fields: { summary: i.summary, description: i.description, status: { name: status[m[1]], statusCategory: { key: CATEGORY[status[m[1]]] } } } });
    }
    if (req.method === 'GET' && (m = /^\/rest\/api\/3\/issue\/([\w-]+)\/transitions$/.exec(req.url))) {
      const stuck = opts.locked && CATEGORY[status[m[1]]] === 'done';
      return send(200, { transitions: stuck ? [] : Object.entries(NAMES).map(([id, name]) => ({ id, to: { name, statusCategory: { key: CATEGORY[name] } } })) });
    }
    if (req.method === 'POST' && (m = /^\/rest\/api\/3\/issue\/([\w-]+)\/transitions$/.exec(req.url))) { status[m[1]] = NAMES[JSON.parse(body).transition.id]; res.writeHead(204); return res.end(); }
    return send(404, {});
  });
});
server.listen(0, '127.0.0.1', () => process.stdout.write('port ' + server.address().port + '\n'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
