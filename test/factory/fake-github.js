'use strict';
// A stand-in for the GitHub Issues REST API, run as its own process so a test can drive the factory CLI with spawnSync while this answers.
//   node fake-github.js <calls file>    prints "port <n>" once listening; appends one JSON line per request to <calls file>
// Answers what the github adapter uses: create an issue, read it, patch its labels and state.
const http = require('http'); const fs = require('fs');
const log = process.argv[2];
let n = 0; const issues = {};
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => { body += c; });
  req.on('end', () => {
    fs.appendFileSync(log, JSON.stringify({ method: req.method, url: req.url, auth: req.headers.authorization || null, body: body ? JSON.parse(body) : null }) + '\n');
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    let m; const b = body ? JSON.parse(body) : {};
    if (req.method === 'POST' && req.url === '/repos/o/r/issues') { n += 1; issues[n] = { number: n, state: 'open', labels: (b.labels || []).map((name) => ({ name })) }; return send(201, issues[n]); }
    if ((m = /^\/repos\/o\/r\/issues\/(\d+)$/.exec(req.url)) && issues[m[1]]) {
      if (req.method === 'PATCH') { const i = issues[m[1]]; if (b.state) i.state = b.state; if (b.labels) i.labels = b.labels.map((name) => ({ name })); }
      return send(200, issues[m[1]]);
    }
    return send(404, {});
  });
});
server.listen(0, '127.0.0.1', () => process.stdout.write('port ' + server.address().port + '\n'));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
