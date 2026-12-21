'use strict';
// Shared by the installer's parts: where the kit is, how to stop with a message, and the settings merge.
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..'); // the kit's own folder
const U = require('./hooks-file');
const REPO_CLAUDE = '${CLAUDE_PROJECT_DIR}/.claude'; // Claude Code fills this in with the repo root at run time
/** The folder holding hook.js that the hook commands name: the installed copy, or src/core in the kit's own folder. */
const hookDir = (repo) => (path.resolve(repo) === ROOT ? '${CLAUDE_PROJECT_DIR}/src/core' : REPO_CLAUDE + '/core');
const die = (msg) => { console.error(msg); process.exit(1); };
module.exports = { ROOT, U, fwd: U.fwd, REPO_CLAUDE, hookDir, die };
