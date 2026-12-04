#!/usr/bin/env node
'use strict';
// Runs every test file. Works on Windows shells that do not expand *.test.js. Node 18+.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const dirs = ['hooks/test', 'skills/flow/test'].map((d) => path.join(__dirname, d));
const files = dirs.flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.test.js')).map((f) => path.join(d, f)));
const r = cp.spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
