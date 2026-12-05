'use strict';
// A key, token, private key or database password is never written into a file or put into a command (.env files excepted).
// Documentation examples and placeholders are not secrets (guards/secrets.js placeholder()).
const path = require('path');
const S = require('../secrets'); const { EDITS, texts } = require('../common');
module.exports = {
  id: 'secrets', event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: 'A key, token or password written into a file (not .env) or put into a command; documented examples are fine',
  run(input) {
    const tool = input.tool_name; const ti = input.tool_input || {};
    if (tool === 'Bash' || tool === 'PowerShell') { const k = S.kindOf(ti.command); return k ? { block: 'this command carries something that looks like a key or password (' + k + '). Never put a secret in a command, a commit or a message; read it from the environment.' } : null; }
    if (!EDITS.includes(tool)) return null;
    const file = String(ti.file_path || ti.notebook_path || ''); if (/^\.env(\..+)?$/.test(path.basename(file))) return null;
    const [before, after] = texts(tool, ti); const k = S.kindOf(after);
    if (!k || S.kindOf(before)) return null;
    return { block: 'this writes something that looks like a key or password (' + k + ') into ' + file.replace(/\\/g, '/').replace(/^.*?([^/]+\/[^/]+)$/, '$1') + '. Secrets live in .env files or a secret store, never in code. A placeholder that is all one character (sk-ant-xxxx...) or a documented example (ending in EXAMPLE) is fine.' };
  },
};
