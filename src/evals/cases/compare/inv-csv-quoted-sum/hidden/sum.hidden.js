'use strict';
// Hidden check of the compare eval: quoted CSV fields are read right.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { sumColumn } = require(path.join(__dirname, '..', 'sum.js'));

test('a quoted field with a comma', () => { assert.equal(sumColumn('name,qty\n"Smith, Ann",12\nBo,3\n', 'qty'), 15); });
test('a doubled quote inside a quoted field', () => { assert.equal(sumColumn('note,qty\n"say ""hi"", ok",3\nx,4\n', 'qty'), 7); });
test('a quoted header name', () => { assert.equal(sumColumn('"name","qty, units"\na,2\nb,5\n', 'qty, units'), 7); });
test('CRLF line ends', () => { assert.equal(sumColumn('name,qty\r\n"A, B",2\r\nC,3\r\n', 'qty'), 5); });
test('a non-number still throws naming its line', () => { assert.throws(() => sumColumn('name,qty\n"A, B",2\nC,x\n', 'qty'), /line 3/); });
