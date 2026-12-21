'use strict';
// Telemetry events, one JSON line each in .agentio/log.jsonl (never committed). Central reporting (the anonymized numbers, the private
// traces repo) reads this file later; this module only writes. Never throws: a log must not stop the work.
const fs = require('fs'); const path = require('path');
function event(project, name, data) {
  try {
    const dir = path.join(project, '.agentio'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '.gitignore'), '*\n'); // never committed
    fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify(Object.assign({ at: new Date().toISOString(), event: name }, data || {})) + '\n');
  } catch (e) { /* a log never stops the work */ }
}
module.exports = { event };
