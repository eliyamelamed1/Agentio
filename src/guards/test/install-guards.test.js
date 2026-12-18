'use strict';
// The installer wires one launcher per event: no duplicates, the old three commands migrated, --remove and --check aware of it,
// and the live guards inside the kit fingerprint.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, cp, tmp, installInto, HOME } = H;
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const cmds = (s) => Object.fromEntries(Object.entries(s.hooks || {}).map(([ev, gs]) => [ev, gs.flatMap((g) => (g.hooks || []).map((h) => h.command))]));
const LAUNCH = (ev) => 'node "${CLAUDE_PROJECT_DIR}/.claude/guards/launch.js" ' + ev;

test('The installed settings hold one command per event: the launcher', () => {
  const d = tmp('instrepo-'); const r = installInto(d); assert.equal(r.status, 0, r.stderr + r.stdout);
  const s = json(d + '/.claude/settings.json');
  assert.deepEqual(cmds(s), { UserPromptSubmit: [LAUNCH('UserPromptSubmit')], PreToolUse: [LAUNCH('PreToolUse')], Stop: [LAUNCH('Stop')], SubagentStart: [LAUNCH('SubagentStart')], SubagentStop: [LAUNCH('SubagentStop')], PreCompact: [LAUNCH('PreCompact')], SessionStart: [LAUNCH('SessionStart')], PostToolUse: [LAUNCH('PostToolUse')] });
  assert.equal(s.hooks.SubagentStart[0].hooks[0].timeout, 15); assert.equal(s.hooks.SubagentStop[0].hooks[0].timeout, 15);
  assert.equal(s.hooks.PreCompact[0].hooks[0].timeout, 15); assert.equal(s.hooks.SessionStart[0].hooks[0].timeout, 15); assert.equal(s.hooks.SessionStart[0].matcher, 'compact', 'only the session start after a compaction');
  assert.doesNotMatch(JSON.stringify(s), /autoCompact|AUTOCOMPACT|"env"/i, 'nothing changes when a compaction happens');
  assert.equal(s.hooks.PreToolUse[0].matcher, 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell|Agent|Task|CronCreate|ScheduleWakeup|RemoteTrigger|mcp__.*send_later.*|mcp__.*trigger.*');
  assert.equal(s.hooks.PreToolUse[0].hooks[0].timeout, 300, 'the pre-push gate stops 30 s before this');
  assert.equal(s.hooks.PreToolUse[0].hooks[0].onFailure, 'block', 'a guard that times out or crashes blocks the call');
  assert.equal(s.hooks.Stop[0].hooks[0].timeout, 900);
  assert.equal(fs.existsSync(d + '/.claude/guards/prompt.js'), false, 'the busy/free prompt check is gone');
  for (const f of ['launch.js', 'receipts.js', 'common.js', 'firings.js', 'secrets.js', 'prepush.js', 'context.js', 'rules/secrets.js', 'rules/flow-guard.js']) assert.ok(fs.existsSync(d + '/.claude/guards/' + f), f);
  assert.equal(fs.existsSync(d + '/.claude/guards/README.md'), false);
  assert.ok(fs.existsSync(d + '/.claude/hooks/independence.js'), 'the independence guard stays beside the hooks');
});
test('A repo that still has the previous Agentio layout upgrades cleanly: the old three commands become the launcher, nothing twice', () => {
  const d = tmp('instold-'); fs.mkdirSync(d + '/.claude');
  const old = (f) => ({ type: 'command', command: 'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/' + f + '"', timeout: 15 });
  fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify({ model: 'm', hooks: {
    UserPromptSubmit: [{ hooks: [old('flow-turn.js'), { type: 'command', command: 'echo mine' }] }],
    PreToolUse: [{ matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell', hooks: [old('flow-guard.js')] }],
    Stop: [{ hooks: [Object.assign(old('flow-proof.js'), { timeout: 900 })] }] } }, null, 2));
  assert.equal(installInto(d).status, 0); assert.equal(installInto(d).status, 0);
  const s = json(d + '/.claude/settings.json'); const c = cmds(s);
  assert.deepEqual(c.UserPromptSubmit, [LAUNCH('UserPromptSubmit'), 'echo mine']); assert.deepEqual(c.PreToolUse, [LAUNCH('PreToolUse')]); assert.deepEqual(c.Stop, [LAUNCH('Stop')]);
  assert.equal(s.model, 'm'); assert.ok(!JSON.stringify(s).includes('flow-turn.js'));
  assert.deepEqual(c.SubagentStart, [LAUNCH('SubagentStart')]); assert.deepEqual(c.SubagentStop, [LAUNCH('SubagentStop')]);
  assert.deepEqual(c.PreCompact, [LAUNCH('PreCompact')]); assert.deepEqual(c.SessionStart, [LAUNCH('SessionStart')]);
  const r = installInto(d, '--remove'); assert.equal(r.status, 0); assert.match(r.stdout, /Removed 8 Agentio hook/);
  assert.deepEqual(cmds(json(d + '/.claude/settings.json')), { UserPromptSubmit: ['echo mine'] });
});
test('--check names a missing launcher event, and a changed live guard', () => {
  const d = tmp('instcheck-'); assert.equal(installInto(d, '--home', '--check').status, 1);
  assert.equal(installInto(d, '--home').status, 0); assert.equal(installInto(d, '--home', '--check').status, 0, installInto(d, '--home', '--check').stderr);
  const s = json(d + '/.claude/settings.json'); delete s.hooks.Stop; fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(s));
  let r = installInto(d, '--home', '--check'); assert.equal(r.status, 1); assert.match(r.stderr, /no Stop hook .*launch\.js/);
  // Both shapes of the PreToolUse entry pass: with "onFailure": "block" (the kit's) and without it (an older hand-made copy).
  assert.equal(installInto(d, '--home').status, 0); const s2 = json(d + '/.claude/settings.json'); delete s2.hooks.PreToolUse[0].hooks[0].onFailure; fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(s2));
  assert.equal(installInto(d, '--home', '--check').status, 0, 'no onFailure is accepted');
  // SessionStart is live again (the state given back after a compaction): a missing one is named by --check, and an older install's
  // launcher there (no matcher) is ours, kept once, never named as old.
  delete s2.hooks.SessionStart; fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(s2));
  r = installInto(d, '--home', '--check'); assert.equal(r.status, 1); assert.match(r.stderr, /no SessionStart hook .*launch\.js/);
  s2.hooks.SessionStart = [{ hooks: [{ type: 'command', command: LAUNCH('SessionStart'), timeout: 15 }] }]; fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(s2));
  r = installInto(d, '--home', '--check'); assert.equal(r.status, 0, r.stderr); assert.doesNotMatch(r.stderr, /old +\.claude/);
  assert.equal(installInto(d, '--home').status, 0); assert.deepEqual(cmds(json(d + '/.claude/settings.json')).SessionStart, [LAUNCH('SessionStart')]);
  fs.appendFileSync(d + '/.claude/guards/rules/secrets.js', '//x');
  r = installInto(d, '--home', '--check'); assert.equal(r.status, 1); assert.match(r.stderr, /differs +\.claude\/guards\/rules\/secrets\.js/);
  // A rule the kit no longer has must not keep running from an older copy: .claude/guards/ is mirrored.
  fs.writeFileSync(d + '/.claude/guards/rules/gone.js', 'module.exports = {};');
  assert.match(installInto(d, '--home', '--check').stderr, /extra +\.claude\/guards\/rules\/gone\.js/);
  assert.equal(installInto(d, '--home').status, 0); assert.equal(fs.existsSync(d + '/.claude/guards/rules/gone.js'), false);
  assert.equal(installInto(d, '--home', '--check').status, 0);
});
test('The kit fingerprint covers the live guards: a changed rule during a flow voids approval until "kit ok"', () => {
  const d = tmp('instkit-'); assert.equal(installInto(d).status, 0);
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'k', scripts: { test: 'node -e 0' } }));
  const cliK = (...a) => cp.spawnSync(process.execPath, [d + '/.claude/hooks/flow-state.js', ...a], { cwd: d, encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  assert.equal(cliK('start', 'feature', 'x').status, 0);
  fs.appendFileSync(d + '/.claude/guards/rules/no-bypass.js', '\n// loosened\n');
  const out = H.say(d, 'go', { launcher: d + '/.claude/guards/launch.js' }).out;
  assert.match(out, /KIT CHANGED DURING A FLOW: .*guards\/rules\/no-bypass\.js/);
});
test('--cloud: the setup script adds the launcher to the user settings, once', () => {
  const d = tmp('instcloud-'); assert.equal(installInto(d, '--cloud').status, 0);
  const sh = cp.spawnSync(process.execPath, [d + '/.claude/hooks/agentio-user-hooks.js'], { encoding: 'utf8', env: Object.assign({}, process.env, { HOME, USERPROFILE: HOME }) });
  assert.equal(sh.status, 0, sh.stderr); cp.spawnSync(process.execPath, [d + '/.claude/hooks/agentio-user-hooks.js'], { env: Object.assign({}, process.env, { HOME }) });
  const c = cmds(json(HOME + '/.claude/settings.json'));
  for (const ev of ['UserPromptSubmit', 'PreToolUse', 'Stop', 'SubagentStart', 'SubagentStop', 'PreCompact', 'SessionStart', 'PostToolUse']) assert.deepEqual(c[ev], ['node "' + d + '/.claude/guards/launch.js" ' + ev], ev);
  assert.deepEqual(Object.keys(c).sort(), ['PostToolUse', 'PreCompact', 'PreToolUse', 'SessionStart', 'Stop', 'SubagentStart', 'SubagentStop', 'UserPromptSubmit'], 'the eight events only');
});
void path;
