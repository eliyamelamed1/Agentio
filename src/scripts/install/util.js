'use strict';
// Shared by the installer's parts: where the kit is, how to stop with a message, and the settings merge it shares with the cloud setup.
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..'); // the kit's own folder
const KIT = path.join(ROOT, 'src', 'workflow'); // the one engine; targets keep the names .claude/hooks/flow-*.js and .claude/skills/flow/
const U = require(path.join(KIT, 'hooks', 'agentio-user-hooks.js'));
const REPO_CLAUDE = '${CLAUDE_PROJECT_DIR}/.claude'; // Claude Code fills this in with the repo root at run time
const die = (msg) => { console.error(msg); process.exit(1); };
module.exports = { ROOT, KIT, U, fwd: U.fwd, REPO_CLAUDE, die };
