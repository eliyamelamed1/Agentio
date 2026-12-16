'use strict';
// A task that changes UI files cannot leave verify (nor simplify or review) without a desktop AND a phone screenshot recorded in
// .flow/screens.json: real PNG or JPEG files, the desktop wider than the phone, both taken after the last UI edit (docs/decisions/0019).
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, at, state, setState, fs } = require('./helper');
const { png, jpg, chunk } = require('../../../../test/fixtures/images.js'); // real, decodable images
const UI_TASKS = [{ id: 'T1', title: 'login screen', files: ['src/Login.tsx', 'src/login.js'], tests: ['src/_tests/login.test.js'], redSeen: true, locked: true }];
/** A feature flow at verify whose task changed src/Login.tsx, checks green. */
function uiAtVerify(tasks) {
  const d = project(); at(d, 'verify', { tasks: tasks || UI_TASKS });
  fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/Login.tsx', 'export const Login = () => null;\n'); fs.writeFileSync(d + '/green', '');
  return d;
}
const shots = (d, desktop, phone) => { fs.mkdirSync(d + '/.flow/screens', { recursive: true }); fs.writeFileSync(d + '/.flow/screens/desktop.png', desktop); fs.writeFileSync(d + '/.flow/screens/phone.' + (phone[0] === 0xff ? 'jpg' : 'png'), phone);
  fs.writeFileSync(d + '/.flow/screens.json', JSON.stringify({ desktop: '.flow/screens/desktop.png', phone: '.flow/screens/phone.' + (phone[0] === 0xff ? 'jpg' : 'png') })); };
const past = (d, rel, sec) => { const t = new Date(Date.now() - sec * 1000); fs.utimesSync(d + '/' + rel, t, t); };
const leave = (d) => { assert.equal(cli(d, 'verify').code, 0); return cli(d, 'next'); };

test('screens: a UI task cannot leave verify without .flow/screens.json naming a desktop and a phone screenshot', () => {
  const d = uiAtVerify(); const r = leave(d);
  assert.equal(r.code, 1); assert.match(r.err, /src\/Login\.tsx.*desktop.*phone.*\.flow\/screens\.json/s);
  assert.equal(state(d).phase, 'verify');
});
test('screens: a file that is not a PNG or JPEG, a missing one, or a phone wider than the desktop is refused', () => {
  const d = uiAtVerify();
  shots(d, Buffer.from('not an image'.repeat(300)), png(390, 844)); assert.match(leave(d).err, /desktop.*not a decodable PNG or JPEG/);
  shots(d, png(1440, 900), png(390, 844)); fs.rmSync(d + '/.flow/screens/phone.png'); assert.match(leave(d).err, /phone.*does not exist/);
  shots(d, png(1440, 900), png(1600, 900)); assert.match(leave(d).err, /phone.*narrower than the desktop/);
  shots(d, png(800, 600), png(390, 844)); assert.match(leave(d).err, /desktop.*at least 1000/);
  shots(d, png(1440, 900, 0), png(390, 844)); assert.match(leave(d).err, /desktop.*too small to be a screenshot/); // flat: a few KB
  assert.equal(state(d).phase, 'verify');
});
test('screens: screenshots older than the last UI edit are refused; fresh ones (PNG or JPEG) let verify pass', () => {
  const d = uiAtVerify(); shots(d, png(1440, 900), jpg(1170, 2532));
  past(d, '.flow/screens/desktop.png', 120); const r = leave(d); assert.equal(r.code, 1); assert.match(r.err, /desktop.*before the last UI edit \(src\/Login\.tsx\)/);
  shots(d, png(2880, 1800), jpg(1170, 2532)); past(d, 'src/Login.tsx', 60);
  const ok = leave(d); assert.equal(ok.code, 0, ok.err); assert.equal(state(d).phase, 'review');
});
test('screens: simplify (before verify) and verify pass with fresh screenshots; a UI edit after them blocks leaving review too', () => {
  const d = uiAtVerify(); setState(d, { phase: 'simplify' }); shots(d, png(1440, 900), png(390, 844)); past(d, 'src/Login.tsx', 60);
  assert.equal(leave(d).code, 0); assert.equal(state(d).phase, 'verify');
  assert.equal(leave(d).code, 0); assert.equal(state(d).phase, 'review');
  past(d, '.flow/screens/desktop.png', 30); past(d, '.flow/screens/phone.png', 30); fs.writeFileSync(d + '/src/Login.tsx', 'export const Login = () => 1;\n');
  const r = leave(d); assert.equal(r.code, 1); assert.match(r.err, /before the last UI edit/);
});
test('screens: must-allow: a task with no UI file, a UI test file, or a UI file listed but never written needs no screenshot', () => {
  const plain = project(); at(plain, 'verify', { tasks: [{ id: 'T1', title: 'x', files: ['src/login.js'], tests: ['src/_tests/Login.test.tsx'], redSeen: true }] });
  fs.mkdirSync(plain + '/src/_tests', { recursive: true }); fs.writeFileSync(plain + '/src/_tests/Login.test.tsx', 'x'); fs.writeFileSync(plain + '/green', '');
  const r = leave(plain); assert.equal(r.code, 0, r.err);
  const unwritten = project(); at(unwritten, 'verify', { tasks: [{ id: 'T1', title: 'x', files: ['src/login.js', 'src/Maybe.tsx'], tests: ['t/a.test.js'], redSeen: true }] }); fs.writeFileSync(unwritten + '/green', '');
  const u = leave(unwritten); assert.equal(u.code, 0, u.err);
  const glob = uiAtVerify([{ id: 'T1', title: 'x', files: ['src/**/*.tsx'], tests: ['t/a.test.js'], redSeen: true }]);
  assert.match(leave(glob).err, /src\/Login\.tsx/); // a glob that reaches a UI file counts
  setState(glob, { type: 'research' }); // research has no verify phase; the check is for code flows only
});

test('screens: only a decodable image counts: a PNG with a bad CRC, no pixel data or cut short, a JPEG with no end or no frame header', () => {
  const d = uiAtVerify(); const good = png(1440, 900);
  const badCrc = Buffer.from(good); badCrc[good.length - 20] ^= 0xff; // inside the IDAT data: its CRC no longer matches
  shots(d, badCrc, png(390, 844)); assert.match(leave(d).err, /desktop.*not a decodable PNG or JPEG/);
  const noIdat = Buffer.concat([good.subarray(0, 33), chunk('tEXt', Buffer.alloc(20000, 65)), chunk('IEND', Buffer.alloc(0))]);
  shots(d, noIdat, png(390, 844)); assert.match(leave(d).err, /desktop.*not a decodable/);
  shots(d, good.subarray(0, good.length - 12), png(390, 844)); assert.match(leave(d).err, /desktop.*not a decodable/); // no IEND
  const j = jpg(390, 844); shots(d, good, j.subarray(0, j.length - 2)); assert.match(leave(d).err, /phone.*not a decodable/); // no EOI
  const noSof = Buffer.from(j); noSof[j.indexOf(Buffer.from([0xff, 0xc0])) + 1] = 0xe1; shots(d, good, noSof); assert.match(leave(d).err, /phone.*not a decodable/);
  assert.equal(state(d).phase, 'verify');
});
test('screens: a screenshot path outside the project is refused', () => {
  const d = uiAtVerify(); shots(d, png(1440, 900), png(390, 844));
  const out = require('os').tmpdir() + '/screens-outside-' + process.pid + '.png'; fs.writeFileSync(out, png(1440, 900));
  try { fs.writeFileSync(d + '/.flow/screens.json', JSON.stringify({ desktop: out, phone: '.flow/screens/phone.png' })); assert.match(leave(d).err, /desktop.*outside the project/);
    fs.writeFileSync(d + '/.flow/screens.json', JSON.stringify({ desktop: '../x.png', phone: '.flow/screens/phone.png' })); assert.match(leave(d).err, /desktop.*outside the project/); } finally { fs.rmSync(out, { force: true }); }
});
test('screens: a project reached through a symlink (macOS /tmp, a junction) still finds its own screenshots inside', () => {
  const real = project(); const link = require('path').join(require('os').tmpdir(), 'screens-link-' + process.pid);
  fs.symlinkSync(real, link, process.platform === 'win32' ? 'junction' : 'dir');
  try {
    at(link, 'verify', { tasks: UI_TASKS }); fs.mkdirSync(link + '/src', { recursive: true }); fs.writeFileSync(link + '/src/Login.tsx', 'x\n'); fs.writeFileSync(link + '/green', '');
    past(link, 'src/Login.tsx', 60); shots(link, png(1440, 900), png(390, 844));
    const r = leave(link); assert.equal(r.code, 0, r.err); assert.equal(state(link).phase, 'review');
  } finally { fs.rmSync(link, { force: true }); }
});
