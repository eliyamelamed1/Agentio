'use strict';
// A .env file holds secrets: its content is never printed or sent (cat, less, head, tail, grep with output, echo "$(cat .env)",
// curl -F f=@.env ...). Using it is fine: loading it (source .env, . .env, set -a; source .env, env $(cat .env | xargs) cmd,
// export $(... .env ...)), checking it (test -f, ls, grep -q, diff .env.example .env) and copying the example (cp .env.example .env).
// The Read tool is not covered (a hook on every file read costs too much): deny it in settings (permissions.deny "Read(./.env)").
const path = require('path');
const C = require('../cmd');
const READERS = /^(cat|tac|less|more|head|tail|bat|batcat|nl|grep|egrep|fgrep|rg|ag|awk|gawk|sed|cut|sort|uniq|strings|xxd|od|hexdump|type|get-content|gc)$/;
const PATTERN_FIRST = /^(grep|egrep|fgrep|rg|ag|sed|awk|gawk)$/; // their first word is a pattern or a script, not a file
const QUIET = /^-(q|c|l|L|[a-zA-Z]*[qclL][a-zA-Z]*)$|^--(quiet|silent|count|files-with(out)?-matches)$/; // grep that prints no line
const LOADERS = /^(env|export|set|declare|typeset|eval)$/; // a $(...) fed to these becomes variables, not output
const UPLOAD = /^(curl|wget|http|https|scp|rsync|nc|ncat|socat)$/;
const isEnv = (w) => /^\.env(\.(?!example$|sample$|template$|dist$)[\w.-]+)?$/.test(path.basename(String(w).replace(/^['"]|['"]$/g, '')));
const HOW = ' To use its values, load it without printing (set -a; . ./.env; set +a, or env $(cat .env | xargs) <command>); to check a key is there: grep -q KEY .env.';
const no = (f, what) => ({ block: f + ' is a .env file and holds secrets: do not ' + what + ' (.env.example is fine).' + HOW });
/** The file a command prints from an env file, or null. */
function printed(c) {
  const v = C.base(c.words[0]); if (!READERS.test(v)) return null;
  const args = c.words.slice(1);
  if (/^(grep|egrep|fgrep|rg|ag)$/.test(v) && args.some((a) => QUIET.test(a))) return null;
  const skip = PATTERN_FIRST.test(v) && !args.some((a) => /^-(e|f)$/.test(a)) ? args.findIndex((a) => !/^-/.test(a)) : -1;
  return args.find((a, i) => i !== skip && isEnv(a)) || null;
}
/** Each $(...) and `...` that reads an env file: fed to a loader it is taken out; fed to anything else it prints it. */
function substitutions(cmd) {
  let out = cmd; let bad = null;
  out = out.replace(/\$\(([^()]*)\)|`([^`]*)`/g, (all, a, b, at) => {
    const inner = a !== undefined ? a : b;
    const file = C.commands(inner, null).map(printed).find(Boolean); if (!file) return all;
    const before = cmd.slice(0, at).split(/[;&|\n(]/).pop().trim().split(/\s+/).filter((w) => !/^[A-Za-z_]\w*=/.test(w));
    if (LOADERS.test(C.base(before[0] || ''))) return 'LOADED';
    bad = bad || file; return all;
  });
  return { rest: out, bad };
}
module.exports = {
  id: 'env-files', event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: 'Printing or sending a .env file from the shell (loading it is fine)',
  run(input) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    const s = substitutions(C.withoutHeredocs((input.tool_input || {}).command));
    if (s.bad) return no(s.bad, 'print it');
    const fed = /<\s*(\S*\.env(\.[\w.-]+)?)(?=\s|$|[;&|)])/.exec(s.rest);
    if (fed && isEnv(fed[1])) return no(fed[1], 'read or print it');
    for (const c of C.commands(s.rest, input.cwd)) {
      const f = printed(c); if (f) return no(f, 'print it');
      if (UPLOAD.test(C.base(c.words[0]))) {
        const up = c.words.find((w, i) => (/(^|=)@/.test(w) && isEnv(w.replace(/^.*?@/, ''))) || (/^(-T|--upload-file)$/.test(c.words[i - 1] || '') && isEnv(w)) || (/^(scp|rsync)$/.test(C.base(c.words[0])) && isEnv(w)));
        if (up) return no(up.replace(/^.*?@/, ''), 'send it anywhere');
      }
    }
    return null;
  },
};
