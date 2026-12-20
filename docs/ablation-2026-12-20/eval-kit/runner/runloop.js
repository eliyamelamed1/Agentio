'use strict';
// node runner/runloop.js <abl-run args...> — runs `abl-run.js run <args>` and again after a usage-limit stop (waits 20 min) or a broken run (3 tries).
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const out = path.resolve(args[args.indexOf('--out') + 1]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let broken = 0;
  for (let round = 1; round < 60; round++) {
    console.log(new Date().toISOString() + ' round ' + round);
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'abl-run.js'), 'run'].concat(args), { stdio: 'inherit', env: Object.assign({}, process.env, { pnpm_config_strict_dep_builds: 'false' }) });
    const stopped = path.join(out, 'stopped.json');
    if (r.status === 0 && !fs.existsSync(stopped)) { console.log('finished'); return; }
    const why = fs.existsSync(stopped) ? fs.readFileSync(stopped, 'utf8') : 'exit ' + r.status;
    if (/usage limit/i.test(why)) { console.log('usage limit: waiting 20 min'); await sleep(20 * 60000); } else if (++broken > 3) { console.log('giving up: ' + why); process.exit(1); } else { console.log('broken run, trying again: ' + why.slice(0, 300)); await sleep(60000); }
  }
})();
