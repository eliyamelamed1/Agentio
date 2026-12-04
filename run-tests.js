#!/usr/bin/env node
'use strict';
// Runs every *.test.js under test/ and workflow/. Works on Windows shells that do not expand globs. Node 18+.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const SKIP = new Set(['node_modules', '.git', 'fixtures', 'vendor']);
function find(dir, acc) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) find(p, acc); else if (e.name.endsWith('.test.js')) acc.push(p);
  }
  return acc;
}
const files = ['test', 'workflow'].reduce((acc, d) => find(path.join(__dirname, d), acc), []);
const r = cp.spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
