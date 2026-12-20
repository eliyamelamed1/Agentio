import assert from 'node:assert/strict';
import { test } from 'node:test';
import { query, SqlError } from '../src/index.ts';

const TABLES = {
  emp: [
    { id: 1, name: 'ann', dept_id: 10, salary: 5000, boss: null },
    { id: 2, name: 'bob', dept_id: 10, salary: 4000, boss: 1 },
    { id: 3, name: 'cy', dept_id: 20, salary: 4000, boss: 1 },
    { id: 4, name: 'dee', dept_id: 20, salary: null, boss: 3 },
    { id: 5, name: 'eve', dept_id: null, salary: 3000, boss: 3 },
    { id: 6, name: 'fay', dept_id: 30, salary: 6000, boss: 1 },
    { id: 7, name: 'gus', dept_id: 10, salary: 4000, boss: 2 },
    { id: 8, name: 'hal', dept_id: 20, salary: 2500, boss: 4 },
  ],
  dept: [
    { id: 10, name: 'eng', city: 'oslo' },
    { id: 20, name: 'ops', city: 'rome' },
    { id: 40, name: 'hr', city: null },
  ],
  sale: [
    { emp_id: 1, amt: 100, region: 'n' },
    { emp_id: 1, amt: 250, region: 's' },
    { emp_id: 2, amt: 75, region: 'n' },
    { emp_id: 2, amt: null, region: 'n' },
    { emp_id: 3, amt: 300, region: 's' },
    { emp_id: 9, amt: 10, region: 'e' },
    { emp_id: 6, amt: 100, region: null },
  ],
};
const q = (sql: string, tables = TABLES) => query(tables, sql);
const throwsSql = (sql: string, tables = TABLES) => assert.throws(() => query(tables, sql), (e: unknown) => e instanceof SqlError && e.name === 'SqlError' && e instanceof Error, sql);

// The expected rows below were produced by SQLite on the same tables (queries where SQLite and the task agree).
const CHECKED: [string, Record<string, unknown>[]][] = [
  ["SELECT id, name FROM emp ORDER BY id", [{"id":1,"name":"ann"},{"id":2,"name":"bob"},{"id":3,"name":"cy"},{"id":4,"name":"dee"},{"id":5,"name":"eve"},{"id":6,"name":"fay"},{"id":7,"name":"gus"},{"id":8,"name":"hal"}]],
  ["SELECT * FROM dept ORDER BY id", [{"id":10,"name":"eng","city":"oslo"},{"id":20,"name":"ops","city":"rome"},{"id":40,"name":"hr","city":null}]],
  ["SELECT name AS n, salary + 100 AS raised FROM emp ORDER BY id", [{"n":"ann","raised":5100},{"n":"bob","raised":4100},{"n":"cy","raised":4100},{"n":"dee","raised":null},{"n":"eve","raised":3100},{"n":"fay","raised":6100},{"n":"gus","raised":4100},{"n":"hal","raised":2600}]],
  ["SELECT id FROM emp WHERE salary = 4000 ORDER BY id", [{"id":2},{"id":3},{"id":7}]],
  ["SELECT id FROM emp WHERE salary <> 4000 ORDER BY id", [{"id":1},{"id":5},{"id":6},{"id":8}]],
  ["SELECT id FROM emp WHERE NOT salary = 4000 ORDER BY id", [{"id":1},{"id":5},{"id":6},{"id":8}]],
  ["SELECT id FROM emp WHERE salary > 3000 AND dept_id = 10 ORDER BY id", [{"id":1},{"id":2},{"id":7}]],
  ["SELECT id FROM emp WHERE salary > 5500 OR dept_id = 10 ORDER BY id", [{"id":1},{"id":2},{"id":6},{"id":7}]],
  ["SELECT id FROM emp WHERE dept_id IS NULL OR salary IS NULL ORDER BY id", [{"id":4},{"id":5}]],
  ["SELECT id FROM emp WHERE salary IS NOT NULL AND boss IS NOT NULL ORDER BY id", [{"id":2},{"id":3},{"id":5},{"id":6},{"id":7},{"id":8}]],
  ["SELECT id FROM emp WHERE dept_id IN (10, 30) ORDER BY id", [{"id":1},{"id":2},{"id":6},{"id":7}]],
  ["SELECT id FROM emp WHERE dept_id NOT IN (10, 30) ORDER BY id", [{"id":3},{"id":4},{"id":8}]],
  ["SELECT id FROM emp WHERE dept_id IN (10, NULL) ORDER BY id", [{"id":1},{"id":2},{"id":7}]],
  ["SELECT id FROM emp WHERE dept_id NOT IN (10, NULL) ORDER BY id", []],
  ["SELECT id FROM emp WHERE salary BETWEEN 3000 AND 4000 ORDER BY id", [{"id":2},{"id":3},{"id":5},{"id":7}]],
  ["SELECT id FROM emp WHERE salary NOT BETWEEN 3000 AND 4000 ORDER BY id", [{"id":1},{"id":6},{"id":8}]],
  ["SELECT id FROM emp WHERE name LIKE '%e%' ORDER BY id", [{"id":4},{"id":5}]],
  ["SELECT id FROM emp WHERE name LIKE '_o_' ORDER BY id", [{"id":2}]],
  ["SELECT id FROM emp WHERE name NOT LIKE '%e' ORDER BY id", [{"id":1},{"id":2},{"id":3},{"id":6},{"id":7},{"id":8}]],
  ["SELECT id, salary * 2 AS d, salary / 1000.0 AS k, salary % 3 AS m, -salary AS neg FROM emp ORDER BY id", [{"id":1,"d":10000,"k":5,"m":2,"neg":-5000},{"id":2,"d":8000,"k":4,"m":1,"neg":-4000},{"id":3,"d":8000,"k":4,"m":1,"neg":-4000},{"id":4,"d":null,"k":null,"m":null,"neg":null},{"id":5,"d":6000,"k":3,"m":0,"neg":-3000},{"id":6,"d":12000,"k":6,"m":0,"neg":-6000},{"id":7,"d":8000,"k":4,"m":1,"neg":-4000},{"id":8,"d":5000,"k":2.5,"m":1,"neg":-2500}]],
  ["SELECT id, 10 / (salary - 4000) AS z FROM emp WHERE salary IS NOT NULL ORDER BY id", [{"id":1,"z":0.01},{"id":2,"z":null},{"id":3,"z":null},{"id":5,"z":-0.01},{"id":6,"z":0.005},{"id":7,"z":null},{"id":8,"z":-0.006666666666666667}]],
  ["SELECT id, COALESCE(salary, 0) AS s, COALESCE(dept_id, boss, -1) AS c FROM emp ORDER BY id", [{"id":1,"s":5000,"c":10},{"id":2,"s":4000,"c":10},{"id":3,"s":4000,"c":20},{"id":4,"s":0,"c":20},{"id":5,"s":3000,"c":3},{"id":6,"s":6000,"c":30},{"id":7,"s":4000,"c":10},{"id":8,"s":2500,"c":20}]],
  ["SELECT UPPER(name) AS u, LENGTH(name) AS l, LOWER('ABC') AS lo, ABS(0 - salary) AS a FROM emp ORDER BY id", [{"u":"ANN","l":3,"lo":"abc","a":5000},{"u":"BOB","l":3,"lo":"abc","a":4000},{"u":"CY","l":2,"lo":"abc","a":4000},{"u":"DEE","l":3,"lo":"abc","a":null},{"u":"EVE","l":3,"lo":"abc","a":3000},{"u":"FAY","l":3,"lo":"abc","a":6000},{"u":"GUS","l":3,"lo":"abc","a":4000},{"u":"HAL","l":3,"lo":"abc","a":2500}]],
  ["SELECT name FROM emp ORDER BY salary, id", [{"name":"dee"},{"name":"hal"},{"name":"eve"},{"name":"bob"},{"name":"cy"},{"name":"gus"},{"name":"ann"},{"name":"fay"}]],
  ["SELECT name FROM emp ORDER BY salary DESC, id", [{"name":"fay"},{"name":"ann"},{"name":"bob"},{"name":"cy"},{"name":"gus"},{"name":"eve"},{"name":"hal"},{"name":"dee"}]],
  ["SELECT name FROM emp ORDER BY dept_id DESC, salary, id DESC", [{"name":"fay"},{"name":"dee"},{"name":"hal"},{"name":"cy"},{"name":"gus"},{"name":"bob"},{"name":"ann"},{"name":"eve"}]],
  ["SELECT name, salary AS pay FROM emp ORDER BY pay DESC, name", [{"name":"fay","pay":6000},{"name":"ann","pay":5000},{"name":"bob","pay":4000},{"name":"cy","pay":4000},{"name":"gus","pay":4000},{"name":"eve","pay":3000},{"name":"hal","pay":2500},{"name":"dee","pay":null}]],
  ["SELECT id FROM emp ORDER BY salary * -1, id", [{"id":4},{"id":6},{"id":1},{"id":2},{"id":3},{"id":7},{"id":5},{"id":8}]],
  ["SELECT id FROM emp ORDER BY id LIMIT 3", [{"id":1},{"id":2},{"id":3}]],
  ["SELECT id FROM emp ORDER BY id LIMIT 3 OFFSET 2", [{"id":3},{"id":4},{"id":5}]],
  ["SELECT id FROM emp ORDER BY id LIMIT 3 OFFSET 20", []],
  ["SELECT id FROM emp ORDER BY id LIMIT 0", []],
  ["SELECT DISTINCT salary FROM emp ORDER BY salary", [{"salary":null},{"salary":2500},{"salary":3000},{"salary":4000},{"salary":5000},{"salary":6000}]],
  ["SELECT DISTINCT dept_id, salary FROM emp ORDER BY dept_id, salary", [{"dept_id":null,"salary":3000},{"dept_id":10,"salary":4000},{"dept_id":10,"salary":5000},{"dept_id":20,"salary":null},{"dept_id":20,"salary":2500},{"dept_id":20,"salary":4000},{"dept_id":30,"salary":6000}]],
  ["SELECT DISTINCT boss AS b FROM emp ORDER BY b DESC", [{"b":4},{"b":3},{"b":2},{"b":1},{"b":null}]],
  ["SELECT COUNT(*) AS n, COUNT(salary) AS s, COUNT(DISTINCT salary) AS ds, SUM(salary) AS t, AVG(salary) AS a, MIN(salary) AS lo, MAX(salary) AS hi FROM emp", [{"n":8,"s":7,"ds":5,"t":28500,"a":4071.4285714285716,"lo":2500,"hi":6000}]],
  ["SELECT COUNT(*) AS n, SUM(salary) AS t, AVG(salary) AS a, MIN(name) AS lo, MAX(name) AS hi FROM emp WHERE id > 100", [{"n":0,"t":null,"a":null,"lo":null,"hi":null}]],
  ["SELECT dept_id, COUNT(*) AS n, SUM(salary) AS t FROM emp GROUP BY dept_id ORDER BY dept_id", [{"dept_id":null,"n":1,"t":3000},{"dept_id":10,"n":3,"t":13000},{"dept_id":20,"n":3,"t":6500},{"dept_id":30,"n":1,"t":6000}]],
  ["SELECT dept_id, COUNT(*) AS n FROM emp GROUP BY dept_id HAVING COUNT(*) > 1 ORDER BY dept_id", [{"dept_id":10,"n":3},{"dept_id":20,"n":3}]],
  ["SELECT dept_id, AVG(salary) AS a FROM emp GROUP BY dept_id HAVING AVG(salary) >= 4000 ORDER BY a DESC, dept_id", [{"dept_id":30,"a":6000},{"dept_id":10,"a":4333.333333333333}]],
  ["SELECT dept_id, salary, COUNT(*) AS n FROM emp GROUP BY dept_id, salary ORDER BY dept_id, salary", [{"dept_id":null,"salary":3000,"n":1},{"dept_id":10,"salary":4000,"n":2},{"dept_id":10,"salary":5000,"n":1},{"dept_id":20,"salary":null,"n":1},{"dept_id":20,"salary":2500,"n":1},{"dept_id":20,"salary":4000,"n":1},{"dept_id":30,"salary":6000,"n":1}]],
  ["SELECT dept_id FROM emp GROUP BY dept_id ORDER BY COUNT(*) DESC, dept_id", [{"dept_id":10},{"dept_id":20},{"dept_id":null},{"dept_id":30}]],
  ["SELECT dept_id, MAX(salary) - MIN(salary) AS spread FROM emp GROUP BY dept_id ORDER BY dept_id", [{"dept_id":null,"spread":0},{"dept_id":10,"spread":1000},{"dept_id":20,"spread":1500},{"dept_id":30,"spread":0}]],
  ["SELECT COUNT(*) AS n FROM emp HAVING COUNT(*) > 100", []],
  ["SELECT e.name AS emp, d.name AS dept FROM emp e JOIN dept d ON e.dept_id = d.id ORDER BY e.id", [{"emp":"ann","dept":"eng"},{"emp":"bob","dept":"eng"},{"emp":"cy","dept":"ops"},{"emp":"dee","dept":"ops"},{"emp":"gus","dept":"eng"},{"emp":"hal","dept":"ops"}]],
  ["SELECT e.name AS emp, d.name AS dept FROM emp e INNER JOIN dept AS d ON d.id = e.dept_id AND d.city <> 'rome' ORDER BY e.id", [{"emp":"ann","dept":"eng"},{"emp":"bob","dept":"eng"},{"emp":"gus","dept":"eng"}]],
  ["SELECT e.name AS emp, d.name AS dept, d.city AS city FROM emp e LEFT JOIN dept d ON e.dept_id = d.id ORDER BY e.id", [{"emp":"ann","dept":"eng","city":"oslo"},{"emp":"bob","dept":"eng","city":"oslo"},{"emp":"cy","dept":"ops","city":"rome"},{"emp":"dee","dept":"ops","city":"rome"},{"emp":"eve","dept":null,"city":null},{"emp":"fay","dept":null,"city":null},{"emp":"gus","dept":"eng","city":"oslo"},{"emp":"hal","dept":"ops","city":"rome"}]],
  ["SELECT e.name AS emp, d.name AS dept FROM emp e LEFT JOIN dept d ON e.dept_id = d.id AND d.city = 'oslo' ORDER BY e.id", [{"emp":"ann","dept":"eng"},{"emp":"bob","dept":"eng"},{"emp":"cy","dept":null},{"emp":"dee","dept":null},{"emp":"eve","dept":null},{"emp":"fay","dept":null},{"emp":"gus","dept":"eng"},{"emp":"hal","dept":null}]],
  ["SELECT e.name AS emp, d.name AS dept FROM emp e LEFT OUTER JOIN dept d ON e.dept_id = d.id WHERE d.id IS NULL ORDER BY e.id", [{"emp":"eve","dept":null},{"emp":"fay","dept":null}]],
  ["SELECT d.name AS dept, e.name AS emp FROM dept d LEFT JOIN emp e ON e.dept_id = d.id ORDER BY d.id, e.id", [{"dept":"eng","emp":"ann"},{"dept":"eng","emp":"bob"},{"dept":"eng","emp":"gus"},{"dept":"ops","emp":"cy"},{"dept":"ops","emp":"dee"},{"dept":"ops","emp":"hal"},{"dept":"hr","emp":null}]],
  ["SELECT e.name AS emp, b.name AS boss FROM emp e LEFT JOIN emp b ON e.boss = b.id ORDER BY e.id", [{"emp":"ann","boss":null},{"emp":"bob","boss":"ann"},{"emp":"cy","boss":"ann"},{"emp":"dee","boss":"cy"},{"emp":"eve","boss":"cy"},{"emp":"fay","boss":"ann"},{"emp":"gus","boss":"bob"},{"emp":"hal","boss":"dee"}]],
  ["SELECT e.name AS emp, s.amt AS amt FROM emp e JOIN sale s ON s.emp_id = e.id ORDER BY e.id, s.amt", [{"emp":"ann","amt":100},{"emp":"ann","amt":250},{"emp":"bob","amt":null},{"emp":"bob","amt":75},{"emp":"cy","amt":300},{"emp":"fay","amt":100}]],
  ["SELECT d.name AS dept, COUNT(*) AS n, SUM(e.salary) AS pay FROM dept d JOIN emp e ON e.dept_id = d.id GROUP BY d.name ORDER BY d.name", [{"dept":"eng","n":3,"pay":13000},{"dept":"ops","n":3,"pay":6500}]],
  ["SELECT d.name AS dept, COUNT(e.id) AS n FROM dept d LEFT JOIN emp e ON e.dept_id = d.id GROUP BY d.name ORDER BY d.name", [{"dept":"eng","n":3},{"dept":"hr","n":0},{"dept":"ops","n":3}]],
  ["SELECT e.name AS emp, COUNT(s.amt) AS n, SUM(s.amt) AS t FROM emp e LEFT JOIN sale s ON s.emp_id = e.id GROUP BY e.name ORDER BY e.name", [{"emp":"ann","n":2,"t":350},{"emp":"bob","n":1,"t":75},{"emp":"cy","n":1,"t":300},{"emp":"dee","n":0,"t":null},{"emp":"eve","n":0,"t":null},{"emp":"fay","n":1,"t":100},{"emp":"gus","n":0,"t":null},{"emp":"hal","n":0,"t":null}]],
  ["SELECT e.name AS emp, d.city AS city, s.region AS region FROM emp e JOIN dept d ON e.dept_id = d.id JOIN sale s ON s.emp_id = e.id ORDER BY e.id, s.amt", [{"emp":"ann","city":"oslo","region":"n"},{"emp":"ann","city":"oslo","region":"s"},{"emp":"bob","city":"oslo","region":"n"},{"emp":"bob","city":"oslo","region":"n"},{"emp":"cy","city":"rome","region":"s"}]],
  ["SELECT e.name AS emp, d.name AS dept, s.amt AS amt FROM emp e LEFT JOIN dept d ON e.dept_id = d.id LEFT JOIN sale s ON s.emp_id = e.id ORDER BY e.id, s.amt", [{"emp":"ann","dept":"eng","amt":100},{"emp":"ann","dept":"eng","amt":250},{"emp":"bob","dept":"eng","amt":null},{"emp":"bob","dept":"eng","amt":75},{"emp":"cy","dept":"ops","amt":300},{"emp":"dee","dept":"ops","amt":null},{"emp":"eve","dept":null,"amt":null},{"emp":"fay","dept":null,"amt":100},{"emp":"gus","dept":"eng","amt":null},{"emp":"hal","dept":"ops","amt":null}]],
  ["SELECT e.* FROM emp e JOIN dept d ON e.dept_id = d.id WHERE d.city = 'oslo' ORDER BY e.id", [{"id":1,"name":"ann","dept_id":10,"salary":5000,"boss":null},{"id":2,"name":"bob","dept_id":10,"salary":4000,"boss":1},{"id":7,"name":"gus","dept_id":10,"salary":4000,"boss":2}]],
  ["SELECT d.*, e.name AS emp FROM dept d JOIN emp e ON e.dept_id = d.id ORDER BY d.id, e.id", [{"id":10,"name":"eng","city":"oslo","emp":"ann"},{"id":10,"name":"eng","city":"oslo","emp":"bob"},{"id":10,"name":"eng","city":"oslo","emp":"gus"},{"id":20,"name":"ops","city":"rome","emp":"cy"},{"id":20,"name":"ops","city":"rome","emp":"dee"},{"id":20,"name":"ops","city":"rome","emp":"hal"}]],
  ["SELECT x.id, x.name FROM emp AS x WHERE x.id <= 2 ORDER BY x.id", [{"id":1,"name":"ann"},{"id":2,"name":"bob"}]],
  ["SELECT name FROM emp WHERE salary > (1000 + 1000 * 2) ORDER BY name", [{"name":"ann"},{"name":"bob"},{"name":"cy"},{"name":"fay"},{"name":"gus"}]],
  ["SELECT name FROM emp WHERE (dept_id = 10 OR dept_id = 20) AND NOT (salary < 3000 OR salary IS NULL) ORDER BY name", [{"name":"ann"},{"name":"bob"},{"name":"cy"},{"name":"gus"}]],
  ["SELECT id FROM emp WHERE NULL = NULL ORDER BY id", []],
  ["SELECT id FROM emp WHERE NOT (salary > 100 AND salary < 0) ORDER BY id", [{"id":1},{"id":2},{"id":3},{"id":5},{"id":6},{"id":7},{"id":8}]],
  ["SELECT id FROM emp WHERE (salary > 4500 AND NULL) IS NULL ORDER BY id", [{"id":1},{"id":4},{"id":6}]],
  ["SELECT COUNT(DISTINCT dept_id) AS d, COUNT(DISTINCT boss) AS b FROM emp", [{"d":3,"b":4}]],
  ["SELECT region, COUNT(*) AS n, SUM(amt) AS t FROM sale GROUP BY region ORDER BY region", [{"region":null,"n":1,"t":100},{"region":"e","n":1,"t":10},{"region":"n","n":3,"t":175},{"region":"s","n":2,"t":550}]],
  ["SELECT name FROM emp e WHERE e.id IN (1, 3, 5) ORDER BY e.id DESC", [{"name":"eve"},{"name":"cy"},{"name":"ann"}]]
];

test('hidden: 68 queries agree with a reference SQL engine', () => {
  for (const [sql, want] of CHECKED) assert.deepEqual(q(sql), want, sql);
});

test('hidden: tables are not changed, and the same query twice gives the same rows', () => {
  const before = JSON.stringify(TABLES);
  const a = q('SELECT e.name AS n, COUNT(*) AS c FROM emp e LEFT JOIN sale s ON s.emp_id = e.id GROUP BY e.name ORDER BY n');
  assert.equal(JSON.stringify(TABLES), before);
  assert.deepEqual(q('SELECT e.name AS n, COUNT(*) AS c FROM emp e LEFT JOIN sale s ON s.emp_id = e.id GROUP BY e.name ORDER BY n'), a);
  const rows = q('SELECT * FROM dept');
  rows[0].name = 'changed';
  assert.equal(TABLES.dept[0].name, 'eng');
});

test('hidden: booleans, and the results of IS NULL and comparisons are booleans', () => {
  const t = { f: [{ a: true, b: 1 }, { a: false, b: null }, { a: null, b: 3 }] };
  assert.deepEqual(q('SELECT a, b IS NULL AS m, (b > 2) AS big FROM f', t), [{ a: true, m: false, big: false }, { a: false, m: true, big: null }, { a: null, m: false, big: true }]);
  assert.deepEqual(q('SELECT b FROM f WHERE a', t), [{ b: 1 }]);
  assert.deepEqual(q('SELECT b FROM f WHERE NOT a', t), [{ b: null }]);
  assert.deepEqual(q('SELECT b FROM f WHERE a = TRUE', t), [{ b: 1 }]);
  assert.deepEqual(q('SELECT b FROM f ORDER BY a', t), [{ b: 3 }, { b: null }, { b: 1 }]);
  assert.deepEqual(q('SELECT MIN(a) AS lo, MAX(a) AS hi FROM f', t), [{ lo: false, hi: true }]);
});

test('hidden: names are case sensitive, keywords are not, and a trailing semicolon is fine', () => {
  throwsSql('SELECT Id FROM emp');
  throwsSql('SELECT id FROM EMP');
  assert.deepEqual(q('select id from emp where id = 1;'), [{ id: 1 }]);
  assert.deepEqual(q('SeLeCt id FrOm emp WhErE id = 1 oRdEr bY id'), [{ id: 1 }]);
});

test('hidden: GROUP BY keeps the order of first appearance, nulls are one group', () => {
  const t = { x: [{ k: 'b', v: 1 }, { k: null, v: 2 }, { k: 'a', v: 3 }, { k: 'b', v: 4 }, { k: null, v: 5 }, { v: 6 }] };
  assert.deepEqual(q('SELECT k, SUM(v) AS s FROM x GROUP BY k', t), [{ k: 'b', s: 5 }, { k: null, s: 13 }, { k: 'a', s: 3 }]);
});

test('hidden: ORDER BY is stable, nulls are smallest, and ties keep the input order', () => {
  const t = { x: [{ id: 1, k: 2 }, { id: 2, k: null }, { id: 3, k: 1 }, { id: 4, k: 2 }, { id: 5, k: null }, { id: 6, k: 1 }] };
  assert.deepEqual(q('SELECT id FROM x ORDER BY k', t).map((r) => r.id), [2, 5, 3, 6, 1, 4]);
  assert.deepEqual(q('SELECT id FROM x ORDER BY k DESC', t).map((r) => r.id), [1, 4, 3, 6, 2, 5]);
  assert.deepEqual(q('SELECT id FROM x ORDER BY k ASC LIMIT 2 OFFSET 1', t).map((r) => r.id), [5, 3]);
  assert.deepEqual(q('SELECT k, id FROM x ORDER BY k DESC, id DESC', t).map((r) => r.id), [4, 1, 6, 3, 5, 2]);
});

test('hidden: join order is left rows in order, each with its right rows in order; a left join keeps lonely rows', () => {
  const t = { a: [{ k: 1, n: 'a1' }, { k: 2, n: 'a2' }, { k: 1, n: 'a3' }, { k: null, n: 'a4' }], b: [{ k: 1, m: 'b1' }, { k: 1, m: 'b2' }, { k: 3, m: 'b3' }, { k: null, m: 'b4' }] };
  assert.deepEqual(q('SELECT n, m FROM a JOIN b ON a.k = b.k', t), [{ n: 'a1', m: 'b1' }, { n: 'a1', m: 'b2' }, { n: 'a3', m: 'b1' }, { n: 'a3', m: 'b2' }]);
  assert.deepEqual(q('SELECT n, m FROM a LEFT JOIN b ON a.k = b.k', t), [{ n: 'a1', m: 'b1' }, { n: 'a1', m: 'b2' }, { n: 'a2', m: null }, { n: 'a3', m: 'b1' }, { n: 'a3', m: 'b2' }, { n: 'a4', m: null }]);
  assert.deepEqual(q('SELECT n, m FROM a JOIN b ON a.k < b.k', t), [{ n: 'a1', m: 'b3' }, { n: 'a2', m: 'b3' }, { n: 'a3', m: 'b3' }]);
  assert.deepEqual(q('SELECT n, m FROM a JOIN b ON b.k = a.k AND m <> \'b1\' AND n <> \'a3\'', t), [{ n: 'a1', m: 'b2' }]);
  assert.deepEqual(q('SELECT n FROM a JOIN b ON TRUE ORDER BY n DESC LIMIT 1', t), [{ n: 'a4' }]);
  assert.equal(q('SELECT n FROM a JOIN b ON TRUE', t).length, 16);
});

test('hidden: an empty table has no columns', () => {
  const t = { e: [] };
  assert.deepEqual(q('SELECT COUNT(*) AS n FROM e', t), [{ n: 0 }]);
  assert.deepEqual(q('SELECT * FROM e', t), []);
  throwsSql('SELECT x FROM e', t);
  assert.deepEqual(q('SELECT e.id AS i FROM emp e LEFT JOIN dept d ON e.dept_id = d.id WHERE e.id = 1'), [{ i: 1 }]);
});

test('hidden: an aggregate query without GROUP BY always gives one row', () => {
  const t = { x: [{ v: 1 }, { v: 2 }] };
  assert.deepEqual(q('SELECT COUNT(*) AS n, SUM(v) AS s, MAX(v) AS m FROM x WHERE v > 5', t), [{ n: 0, s: null, m: null }]);
  assert.deepEqual(q('SELECT COUNT(*) AS n FROM x WHERE v > 5 HAVING COUNT(*) = 0', t), [{ n: 0 }]);
  assert.deepEqual(q('SELECT v, COUNT(*) AS n FROM x WHERE v > 5 GROUP BY v', t), []);
  assert.deepEqual(q('SELECT COUNT(*) AS n FROM x ORDER BY COUNT(*) DESC', t), [{ n: 2 }]);
});

test('hidden: rows missing a key read as null, and columns come from every row', () => {
  const t = { r: [{ a: 1 }, { b: 2 }, { a: 3, b: 4 }] };
  assert.deepEqual(q('SELECT * FROM r', t), [{ a: 1, b: null }, { a: null, b: 2 }, { a: 3, b: 4 }]);
  assert.deepEqual(q('SELECT b FROM r WHERE a IS NULL', t), [{ b: 2 }]);
  throwsSql('SELECT c FROM r', t);
  throwsSql('SELECT a FROM nope', t);
});

test('hidden: LIKE is case sensitive, % and _ and everything else is literal', () => {
  const t = { s: [{ v: 'Abc' }, { v: 'abc' }, { v: 'a.c' }, { v: 'a%c' }, { v: 'ac' }, { v: 'a\nc' }, { v: null }] };
  assert.deepEqual(q("SELECT v FROM s WHERE v LIKE 'a_c'", t), [{ v: 'abc' }, { v: 'a.c' }, { v: 'a%c' }, { v: 'a\nc' }]);
  assert.deepEqual(q("SELECT v FROM s WHERE v LIKE 'a.c'", t), [{ v: 'a.c' }]);
  assert.deepEqual(q("SELECT v FROM s WHERE v LIKE '%c'", t).length, 6);
  assert.deepEqual(q("SELECT v FROM s WHERE v LIKE 'A%'", t), [{ v: 'Abc' }]);
  assert.deepEqual(q("SELECT v FROM s WHERE v NOT LIKE 'a%'", t), [{ v: 'Abc' }]);
  assert.deepEqual(q("SELECT v FROM s WHERE v LIKE 'a(b|x)c'", t), []);
  assert.deepEqual(q("SELECT v FROM s WHERE v LIKE '%'", t).length, 6);
  throwsSql("SELECT v FROM s WHERE 5 LIKE '5'", t);
});

test('hidden: string values, numbers and escapes in the query', () => {
  const t = { s: [{ v: "it's" }, { v: 'x' }] };
  assert.deepEqual(q("SELECT v FROM s WHERE v = 'it''s'", t), [{ v: "it's" }]);
  assert.deepEqual(q("SELECT .5 + 1 AS a, 3 AS b, 'a' < 'b' AS c, 'B' < 'a' AS d FROM s LIMIT 1", t), [{ a: 1.5, b: 3, c: true, d: true }]);
  assert.deepEqual(q('SELECT 7 % 4 AS a, -7 % 4 AS b, 7 / 0 AS c, 7 % 0 AS d, 1 - -1 AS e, 2 * 3 + 4 AS f, 2 + 3 * 4 AS g, (2 + 3) * 4 AS h FROM s LIMIT 1', t), [{ a: 3, b: -3, c: null, d: null, e: 2, f: 10, g: 14, h: 20 }]);
  assert.deepEqual(q('SELECT 1 <> 2 AS a, 1 != 1 AS b, 2 >= 2 AS c, NOT 1 = 2 AS d FROM s LIMIT 1', t), [{ a: true, b: false, c: true, d: true }]);
});

test('hidden: three-valued logic', () => {
  const t = { s: [{ v: 1 }] };
  const one = (e: string) => q('SELECT ' + e + ' AS r FROM s', t)[0].r;
  assert.equal(one('NULL = NULL'), null);
  assert.equal(one('NULL AND FALSE'), false);
  assert.equal(one('FALSE AND NULL'), false);
  assert.equal(one('NULL AND TRUE'), null);
  assert.equal(one('NULL OR TRUE'), true);
  assert.equal(one('TRUE OR NULL'), true);
  assert.equal(one('NULL OR FALSE'), null);
  assert.equal(one('NOT NULL'), null);
  assert.equal(one('1 IN (2, NULL)'), null);
  assert.equal(one('1 IN (1, NULL)'), true);
  assert.equal(one('1 NOT IN (2, NULL)'), null);
  assert.equal(one('1 NOT IN (2, 3)'), true);
  assert.equal(one('NULL IN (1, 2)'), null);
  assert.equal(one('NULL BETWEEN 1 AND 2'), null);
  assert.equal(one('5 BETWEEN 1 AND NULL'), null);
  assert.equal(one('0 BETWEEN 1 AND NULL'), false);
  assert.equal(one('NULL IS NULL'), true);
  assert.equal(one('1 + NULL'), null);
  assert.equal(one("NULL LIKE 'a'"), null);
  assert.equal(one('1 NOT BETWEEN 1 AND 2'), false);
  assert.equal(one('COALESCE(NULL, NULL)'), null);
  assert.equal(one("COALESCE(NULL, 'x', 3)"), 'x');
});

test('hidden: aggregates ignore nulls, DISTINCT inside COUNT, and aggregates of strings', () => {
  const t = { s: [{ g: 1, v: 3, w: 'b' }, { g: 1, v: null, w: 'a' }, { g: 1, v: 3, w: 'c' }, { g: 2, v: null, w: null }] };
  assert.deepEqual(q('SELECT g, COUNT(*) AS n, COUNT(v) AS c, COUNT(DISTINCT v) AS d, SUM(v) AS s, AVG(v) AS a, MIN(w) AS lo, MAX(w) AS hi FROM s GROUP BY g', t), [{ g: 1, n: 3, c: 2, d: 1, s: 6, a: 3, lo: 'a', hi: 'c' }, { g: 2, n: 1, c: 0, d: 0, s: null, a: null, lo: null, hi: null }]);
  assert.deepEqual(q('SELECT SUM(v) + 1 AS s, COUNT(*) * 2 AS n FROM s', t), [{ s: 7, n: 8 }]);
  assert.deepEqual(q('SELECT g FROM s GROUP BY g HAVING SUM(v) IS NULL', t), [{ g: 2 }]);
  assert.deepEqual(q('SELECT COUNT(DISTINCT w) AS d FROM s', t), [{ d: 3 }]);
  throwsSql('SELECT SUM(w) AS x FROM s', t);
});

test('hidden: DISTINCT is applied before ORDER BY and LIMIT, nulls are equal', () => {
  const t = { s: [{ a: 1, b: null }, { a: 1, b: null }, { a: 2, b: null }, { a: 1, b: 1 }, { a: 2, b: null }] };
  assert.deepEqual(q('SELECT DISTINCT a, b FROM s', t), [{ a: 1, b: null }, { a: 2, b: null }, { a: 1, b: 1 }]);
  assert.deepEqual(q('SELECT DISTINCT a FROM s ORDER BY a DESC LIMIT 1', t), [{ a: 2 }]);
  assert.deepEqual(q('SELECT DISTINCT b FROM s', t), [{ b: null }, { b: 1 }]);
  throwsSql('SELECT DISTINCT a FROM s ORDER BY b', t);
});

test('hidden: ORDER BY may use an output name, an expression on the rows, or an aggregate', () => {
  const t = { s: [{ a: 3, b: 'x' }, { a: 1, b: 'y' }, { a: 2, b: 'x' }] };
  assert.deepEqual(q('SELECT b AS a FROM s ORDER BY a', t).map((r) => r.a), ['x', 'x', 'y']);
  assert.deepEqual(q('SELECT a AS z FROM s ORDER BY a DESC', t), [{ z: 3 }, { z: 2 }, { z: 1 }]);
  assert.deepEqual(q('SELECT a AS z FROM s ORDER BY 0 - a', t), [{ z: 3 }, { z: 2 }, { z: 1 }]);
  assert.deepEqual(q('SELECT b FROM s GROUP BY b ORDER BY SUM(a) DESC', t), [{ b: 'x' }, { b: 'y' }]);
});

test('hidden: a table with an alias is only known by the alias', () => {
  throwsSql('SELECT emp.id FROM emp e');
  assert.deepEqual(q('SELECT e.id FROM emp e WHERE e.id = 1'), [{ id: 1 }]);
  assert.deepEqual(q('SELECT id FROM emp AS e WHERE e.id = 1'), [{ id: 1 }]);
  throwsSql('SELECT a.id FROM emp a JOIN dept a ON a.id = a.id');
  assert.deepEqual(q('SELECT e.name AS a, d.name AS b FROM emp e JOIN emp d ON d.id = e.boss WHERE e.id = 2'), [{ a: 'bob', b: 'ann' }]);
});

test('hidden: errors are SqlErrors', () => {
  const bad = [
    'SELECT FROM emp', 'SELECT id emp', 'SELECT id FROM', 'SELECT id FROM emp WHERE', 'SELECT id FROM emp LIMIT x', 'SELECT id FROM emp LIMIT 1.5', 'SELECT id FROM emp LIMIT -1',
    'SELECT id FROM emp OFFSET 1', "SELECT id FROM emp WHERE name = 'x", 'SELECT id FROM emp WHERE id = = 1', 'SELECT id FROM emp GROUP', 'SELECT id FROM emp;;', 'SELECT id FROM emp junk junk',
    'SELECT nope FROM emp', 'SELECT id FROM emp WHERE nope = 1', 'SELECT e.nope FROM emp e', 'SELECT x.id FROM emp e', 'SELECT id FROM emp e JOIN dept d ON e.dept_id = d.id', 'SELECT id AS i, name AS i FROM emp',
    'SELECT id + 1 FROM emp', 'SELECT COUNT(*) FROM emp', 'SELECT * FROM emp e JOIN dept d ON e.dept_id = d.id', 'SELECT e.id FROM emp e JOIN dept d ON x.id = d.id',
    'SELECT e.id FROM emp e JOIN dept d ON d.id = f.id JOIN emp f ON f.id = e.id', 'SELECT id AS a FROM emp WHERE COUNT(*) > 1', 'SELECT e.id AS a FROM emp e JOIN dept d ON COUNT(*) > 1',
    'SELECT name, COUNT(*) AS n FROM emp', 'SELECT name, COUNT(*) AS n FROM emp GROUP BY dept_id', 'SELECT dept_id AS d FROM emp GROUP BY dept_id HAVING name = 1', 'SELECT SUM(COUNT(*)) AS n FROM emp',
    'SELECT id FROM emp GROUP BY COUNT(*)', 'SELECT id FROM emp GROUP BY id + 1', 'SELECT NOSUCH(id) AS x FROM emp', 'SELECT ABS(id, id) AS x FROM emp', 'SELECT ABS() AS x FROM emp', 'SELECT COUNT(id, id) AS x FROM emp', 'SELECT COUNT() AS x FROM emp', 'SELECT SUM(*) AS x FROM emp',
    "SELECT id FROM emp WHERE name = 1", "SELECT id FROM emp WHERE salary = 'x'", 'SELECT id FROM emp WHERE id', "SELECT id FROM emp WHERE name + 1 > 2", "SELECT id FROM emp WHERE -name = 1", 'SELECT id FROM emp WHERE UPPER(id) = 1', "SELECT ABS(name) AS x FROM emp",
    "SELECT id FROM emp WHERE id IN (1, 'a')", 'SELECT id FROM emp WHERE NOT 1', 'SELECT id FROM emp WHERE 1 AND TRUE',
  ];
  for (const sql of bad) throwsSql(sql);
});
