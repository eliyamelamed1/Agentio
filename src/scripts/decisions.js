#!/usr/bin/env node
'use strict';
// The kit's decision records (docs/decisions/): one file per decision, NNNN-slug.md, and a generated INDEX.md.
//   node src/scripts/decisions.js [dir]            list the records
//   node src/scripts/decisions.js --write [dir]    rewrite INDEX.md
//   node src/scripts/decisions.js --check [dir]    exit 1 when a record lacks a field or INDEX.md is stale
// The code is the flow's own (workflow/hooks/flow-decisions.js): a project's records, written at the end of each flow, are read and
// indexed by the same lines, so the two formats cannot drift. Offline, no dependencies, Node 18+.
const fs = require('fs'); const path = require('path');
const D = require(path.join(__dirname, '..', 'workflow', 'hooks', 'flow-decisions.js'));

const DIR = path.join(__dirname, '..', '..', 'docs', 'decisions');
const list = D.list; const check = D.check;
/** What `node src/scripts/decisions.js --check` reads (scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node src/scripts/decisions.js --check', reads: ['docs/decisions'] };
module.exports = { CHECKED, DIR, list: D.list, indexText: D.indexText, check: D.check };

if (require.main === module) {
  const a = process.argv.slice(2); const dir = path.resolve(a.find((x) => !x.startsWith('--')) || DIR);
  if (a.includes('--write')) { fs.writeFileSync(path.join(dir, 'INDEX.md'), D.indexText(list(dir))); console.log('INDEX.md written (' + list(dir).length + ' decisions).'); }
  else if (a.includes('--check')) { const p = check(dir); if (p.length) { console.error(p.join('\n')); process.exit(1); } console.log('Decisions OK: ' + list(dir).length + ' records, INDEX.md is current.'); }
  else for (const r of list(dir)) console.log(r.id + ' · ' + r.date + ' · ' + r.title);
}
