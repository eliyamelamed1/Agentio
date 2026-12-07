#!/usr/bin/env node
// Status line: the open flow's phases, numbered from 1, always on screen ("1 Interview ✅ · [2 Plan] · 3 Tests first ...").
// Claude Code runs it after every message and while it works, with the session as JSON on stdin.
//   node flow-statusline.js [--then "<command>"]   --then passes the same JSON on to another status line command (its output is dropped)
const cp = require('child_process');
const L = require('./flow-lib.js');
const H = require('./flow-home.js');

function line(input) {
  const cwd = (input.workspace && input.workspace.current_dir) || input.cwd || process.cwd();
  const root = L.projectDir({ cwd });
  const dir = H.isHome(root) ? H.activeProject(root, cwd) : root;
  if (!dir) return 'Flow: several open, none picked';
  const s = L.readState(dir);
  if (!s || s.corrupt) return s && s.corrupt ? 'Flow: state damaged' : 'Flow: none';
  if (!L.isOn(s) && !s.paused) return 'Flow: none';
  const i = s.phases.indexOf(s.phase);
  const steps = s.phases.map((p, k) => (k === i ? '[' + (k + 1) + ' ' + L.LABEL[p] + ']' : (k + 1) + ' ' + L.LABEL[p] + (k < i ? ' ✅' : ''))).join(' · ');
  const name = H.isHome(root) && !H.same(dir, root) ? H.nameOf(root, dir) + ' ' : '';
  return 'Flow ' + name + (s.type || '') + (s.paused ? ' (paused)' : '') + ': ' + steps;
}

let raw = ''; try { raw = require('fs').readFileSync(0, 'utf8'); } catch (e) {}
const k = process.argv.indexOf('--then');
if (k > 0 && process.argv[k + 1]) { try { cp.execSync(process.argv[k + 1], { input: raw, stdio: ['pipe', 'ignore', 'ignore'], timeout: 3000 }); } catch (e) {} }
let input = {}; try { input = JSON.parse(raw || '{}'); } catch (e) {}
let out; try { out = line(input); } catch (e) { out = 'Flow: ?'; }
process.stdout.write(out + '\n');
