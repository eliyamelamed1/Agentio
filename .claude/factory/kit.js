'use strict';
// Where the engine is. Installed, .claude/factory/ sits beside .claude/hooks/ and .claude/team/; in the kit's sources factory/ sits
// beside workflow/hooks/ and team/. One resolver, so no other factory file names those folders.
const fs = require('fs'); const path = require('path');
const HOOKS = fs.existsSync(path.join(__dirname, '..', 'hooks', 'flow-lib.js')) ? path.join(__dirname, '..', 'hooks') : path.join(__dirname, '..', 'workflow', 'hooks');
const engine = (name) => require(path.join(HOOKS, name));
const team = () => require(path.join(__dirname, '..', 'team', 'lib.js'));
/** A guard module (receipts ...): beside the hooks or in guards/, as the engine finds it. */
const guard = (name) => engine('flow-lib').guard(name);
/** The engine's shared library and its home-repo helper, by role, so the CLI's own text names no hook file. */
const lib = () => engine('flow-lib'); const homes = () => engine('flow-home');
module.exports = { HOOKS, engine, team, guard, lib, homes };
