'use strict';
// Readable new code (flow-readable.js, issue 40): notes on long lines, several statements on a line and long functions,
// only on lines added since the flow opened; STATE verify writes them to VERIFY.md and stays green.
const test = require('node:test');
const assert = require('node:assert');
const { fs, project, cli, at } = require('./helper');
const { git } = require('../../../../test/git-words.js');
const R = require('../flow-readable');

const every = (text) => new Set(text.split('\n').map((_, i) => i + 1));

test('flags a long line, a packed line and a long function; strings, comments, regexes and for headers are not statements', () => {
  const long = 'const x = ' + '1 + '.repeat(40) + '1;';
  const packed = 'a(); b();';
  const quiet = [
    "const s = 'a; b';",
    'const r = /x;y/;',
    'for (let i = 0; i < 3; i += 1) i;',
    'c(); // d(); e();',
  ];
  const body = Array.from({ length: R.FUNCTION_MAX + 1 }, () => '  step();');
  const text = [long, packed].concat(quiet, 'function big() {', body, '}').join('\n');
  const notes = R.fileNotes('f.js', text, every(text));
  assert.deepStrictEqual(notes, [
    'f.js:1: line is ' + long.length + ' characters (limit ' + R.LINE_MAX + ')',
    'f.js:2: several statements on one line',
    'f.js:7: function is ' + (R.FUNCTION_MAX + 3) + ' lines (limit ' + R.FUNCTION_MAX + ')',
  ]);
  assert.deepStrictEqual(R.fileNotes('f.js', text, new Set([3])), [], 'old lines are not measured');
});

test('verify formats new code, leaves old lines and test files alone, and notes a long function; it stays green', () => {
  const d = project();
  fs.writeFileSync(d + '/check.js', 'process.exit(0)');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { test: 'node check.js' } }));
  fs.writeFileSync(d + '/old.js', 'a(); b();\n');
  fs.writeFileSync(d + '/.gitignore', '.flow\n');
  git(d, 'init -q');
  git(d, 'add -A');
  git(d, 'commit -qm init');
  at(d, 'verify');
  const body = Array.from({ length: R.FUNCTION_MAX }, () => '  step();').join('\n');
  fs.writeFileSync(d + '/new.js', "  c(); const s = 'x; y'; d(); // e(); f();\nfunction big() {\n" + body + '\n}\n');
  fs.writeFileSync(d + '/old.js', 'a(); b();\nz(); w();\n');
  fs.writeFileSync(d + '/new.test.js', 'g(); h();\n');
  const r = cli(d, 'verify');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /format: 2 new lines rewritten/);
  assert.match(fs.readFileSync(d + '/new.js', 'utf8'), /^  c\(\);\n  const s = 'x; y';\n  d\(\); \/\/ e\(\); f\(\);\nfunction big/);
  assert.equal(fs.readFileSync(d + '/old.js', 'utf8'), 'a(); b();\nz();\nw();\n', 'only the added line is formatted');
  assert.equal(fs.readFileSync(d + '/new.test.js', 'utf8'), 'g(); h();\n', 'a test file is never formatted');
  const verify = fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8');
  assert.match(verify, /RESULT: GREEN/);
  assert.match(verify, /- new\.js:4: function is 42 lines \(limit 40\)/);
  assert.match(verify, /- new\.test\.js:1: several statements on one line/, 'what the formatter leaves is a note');
});

test('the project formatter, when set, runs on the changed code files instead of the kit one', () => {
  const d = project();
  fs.writeFileSync(d + '/check.js', 'process.exit(0)');
  fs.writeFileSync(d + '/fmt.js', "require('fs').appendFileSync('formatted.txt', process.argv.slice(2).join(' '))");
  const commands = { test: 'node check.js', format: 'node fmt.js {files}' };
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands }));
  fs.writeFileSync(d + '/.gitignore', '.flow\nformatted.txt\n');
  git(d, 'init -q');
  git(d, 'add -A');
  git(d, 'commit -qm init');
  at(d, 'verify');
  fs.writeFileSync(d + '/src.js', 'a(); b();\n');
  const r = cli(d, 'verify');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /format: 1 changed file formatted \(node fmt\.js \{files\}\)/);
  assert.equal(fs.readFileSync(d + '/formatted.txt', 'utf8'), 'src.js');
  assert.equal(fs.readFileSync(d + '/src.js', 'utf8'), 'a(); b();\n', 'the kit formatter did not run');
});

test('a long comment line is wrapped at the limit, words kept whole', () => {
  const F = require('../flow-format');
  const words = Array.from({ length: 40 }, (_, i) => 'word' + i).join(' ');
  const out = F.wrapComment('    // ' + words);
  assert.ok(out.length > 1);
  assert.ok(out.every((line) => line.length <= R.LINE_MAX && line.startsWith('    // ')));
  assert.equal(out.map((line) => line.slice(7)).join(' '), words);
});
