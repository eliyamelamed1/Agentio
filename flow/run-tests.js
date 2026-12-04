#!/usr/bin/env node
'use strict';
// Kept so "node run-tests.js" inside flow/ still works. The real runner is at the repo root.
const cp = require('child_process'); const path = require('path');
const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'run-tests.js')], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
