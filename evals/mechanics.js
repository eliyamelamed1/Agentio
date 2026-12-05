'use strict';
// Level 1 mechanics: each case (evals/cases/mechanics/*.json, evals/CASES.md) is a list of steps driven through a REALLY installed kit,
// with the same helpers the installed-kit tests use (test/installed/helper.js): a fresh `node install.js` per case with a throwaway
// HOME, then hook payloads to the installed launcher and commands to the installed flow-state.js. Requiring this file points HOME
// at a throwaway folder (the helper does), so nothing here ever reads or writes the real home.
const fs = require('fs'); const path = require('path');
const K = require(path.join(__dirname, '..', 'test', 'installed', 'helper.js'));

/** A key-shaped string, built here so no file of the kit holds one (the secrets rule would rightly block it). */
const SECRET = () => 'sk-' + 'ant-' + 'a1B2'.repeat(8);
/** {{secret}} and {{sig:<role>:<class>}} (a signed review header with the current hash) in a step's content. */
function expand(kit, text) {
  return String(text || '').replace(/\{\{secret\}\}/g, SECRET).replace(/\{\{sig:([a-z-]+):([a-z]+)\}\}/g, (all, role, cls) => K.sig(role, cls, K.hashOf(kit, cls)));
}
/** A PNG of w x h pixels as far as its header tells (what flow-screens.js reads), 4 KB long. */
function png(w, h) { const b = Buffer.alloc(4096); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }
const agentOf = (s) => (s.agent ? { agent_id: s.agent, agent_type: s.agent.replace(/-\d+$/, '') } : {});
/** Runs one step; returns { r: { code, out, err }, what, checkByDefault }. */
function act(kit, s, kitRoot) {
  if (s.cli) return { r: K.cli(kit, ...s.cli), what: 'cli ' + s.cli.join(' '), dflt: true };
  if (s.say !== undefined) return { r: K.say(kit, s.say), what: 'say "' + s.say + '"' };
  if (s.write) return { r: K.write(kit, s.write, expand(kit, s.content), s.agent), what: 'write ' + s.write + (s.agent ? ' as ' + s.agent : ''), dflt: true };
  if (s.bash) return { r: K.bash(kit, s.bash, agentOf(s)), what: 'bash ' + s.bash + (s.agent ? ' as ' + s.agent : ''), dflt: true };
  if (s.spawn) return { r: K.pre(kit, 'Agent', Object.assign({ description: 'a task', prompt: 'do it' }, s.spawn)), what: 'spawn ' + (s.spawn.subagent_type || 'agent') + (s.spawn.model ? ' on ' + s.spawn.model : ''), dflt: true };
  if (s.stop) return { r: K.stop(kit), what: 'stop' };
  if (s.planReady) { const o = s.planReady === true ? {} : s.planReady; const r = K.planReady(kit, o.tasks, o); return { r: r || { code: 0, out: '', err: '' }, what: 'plan ready' + (o.critic === false ? ' (no critic)' : ''), dflt: true }; }
  if (s.explainPage) return { r: K.explainPage(kit, kitRoot), what: 'explain page', dflt: true };
  if (s.file) { // a change no hook sees: the user's editor, or a command that hides what it writes
    const f = kit.proj + '/' + s.file; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, expand(kit, s.content));
    return { r: { code: 0, out: '', err: '' }, what: 'file ' + s.file };
  }
  if (s.image) { // a screenshot file as a browser tool writes it: a PNG header of the given size, padded
    const f = kit.proj + '/' + s.image; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, png(s.size[0], s.size[1]));
    return { r: { code: 0, out: '', err: '' }, what: 'image ' + s.image };
  }
  if (s.config) { // the user's own edit of the project's agentio.config.json
    const f = kit.proj + '/agentio.config.json'; let c = {}; try { c = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { c = {}; }
    fs.writeFileSync(f, JSON.stringify(Object.assign(c, s.config), null, 2)); return { r: { code: 0, out: '', err: '' }, what: 'config' };
  }
  throw new Error('unknown step: ' + JSON.stringify(s).slice(0, 80));
}
/** What is wrong with one step's answer, or null. expect: blocked (a rule id), allowed, refused (a pattern on stderr), shows / hides
 *  (patterns on the text the agent is shown). A step without expect must be allowed when it is a cli, write, bash or page step. */
function judge(s, x) {
  const e = s.expect || (x.dflt ? { allowed: true } : {}); const r = x.r; const got = 'got exit ' + r.code + (r.err ? ': ' + r.err.trim().split('\n')[0].slice(0, 160) : '');
  if (e.blocked) { if (r.code !== 2) return 'expected blocked by ' + e.blocked + ', ' + got; if (!new RegExp('^\\[' + e.blocked + '\\]', 'm').test(r.err)) return 'expected blocked by ' + e.blocked + ', blocked by: ' + r.err.trim().split('\n')[0].slice(0, 160); }
  if (e.allowed && r.code !== 0) return 'expected allowed, ' + got;
  if (e.refused) { if (r.code !== 1) return 'expected refused, ' + got; if (!new RegExp(e.refused, 'm').test(r.err)) return 'expected refused with /' + e.refused + '/, refused with: ' + r.err.trim().slice(0, 200); }
  if (e.shows && !new RegExp(e.shows, 'm').test(r.out)) return 'expected the text /' + e.shows + '/, shown: ' + (r.out.trim().slice(0, 200) || '(nothing)');
  if (e.hides && new RegExp(e.hides, 'm').test(r.out)) return 'expected no text /' + e.hides + '/, shown: ' + r.out.trim().slice(0, 200);
  return null;
}
/** One case on a freshly installed kit (kitRoot: the kit tree to install, default this one). { id, pass, message, source }. */
function runCase(c, kitRoot) {
  let kit; try { kit = K.install(c.mode === 'home' ? 'home' : 'repo', kitRoot); } catch (e) { return { id: c.id, pass: false, message: 'install failed: ' + String(e.message).slice(0, 200), source: c.source }; }
  for (let i = 0; i < c.steps.length; i++) {
    let x; try { x = act(kit, c.steps[i], kitRoot); } catch (e) { return { id: c.id, pass: false, message: 'step ' + (i + 1) + ': ' + String(e.message).slice(0, 200), source: c.source }; }
    const bad = judge(c.steps[i], x); if (bad) return { id: c.id, pass: false, message: 'step ' + (i + 1) + ' (' + x.what + '): ' + bad, source: c.source };
  }
  fs.rmSync(kit.root, { recursive: true, force: true });
  return { id: c.id, pass: true, message: c.promise || '', source: c.source };
}
function run(cases, kitRoot) { const out = cases.map((c) => runCase(c, kitRoot)); return { cases: out, pass: out.filter((c) => c.pass).length, total: out.length }; }
module.exports = { run, runCase, judge, expand, HOME: K.HOME };
