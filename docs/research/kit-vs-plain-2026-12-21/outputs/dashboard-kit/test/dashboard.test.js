'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function between(source, open, close) {
  const start = source.indexOf(open);
  assert.notEqual(start, -1, `missing block: ${open}`);
  const from = start + open.length;
  const end = source.indexOf(close, from);
  assert.notEqual(end, -1, `unterminated block: ${open}`);
  return source.slice(from, end);
}

const DATA = JSON.parse(between(HTML, '<script type="application/json" id="sales-data">', '</script>'));
const LOGIC = between(HTML, '<script id="app">', '</script>');

const context = { module: { exports: {} } };
vm.runInNewContext(LOGIC, context);
const D = context.module.exports;

const REGIONS = DATA.regions.map((r) => r.name);

function sum(values) {
  return values.reduce((a, b) => a + b, 0);
}

test('data has 12 months and at least two regions, each with revenue and costs', () => {
  assert.equal(DATA.months.length, 12);
  assert.ok(DATA.regions.length >= 2);
  for (const region of DATA.regions) {
    assert.equal(region.revenue.length, 12, `${region.name} revenue`);
    assert.equal(region.costs.length, 12, `${region.name} costs`);
    for (const v of [...region.revenue, ...region.costs]) {
      assert.equal(typeof v, 'number');
      assert.ok(Number.isFinite(v) && v > 0, `${region.name} value ${v}`);
    }
  }
});

test('totals for All equal the sum over every region', () => {
  const totals = D.totals(DATA, 'All');
  const revenue = sum(DATA.regions.map((r) => sum(r.revenue)));
  const costs = sum(DATA.regions.map((r) => sum(r.costs)));
  assert.equal(totals.revenue, revenue);
  assert.equal(totals.costs, costs);
  assert.equal(totals.profit, revenue - costs);
});

test('totals for one region equal that region only', () => {
  const east = DATA.regions.find((r) => r.name === 'East');
  const totals = D.totals(DATA, 'East');
  assert.equal(totals.revenue, sum(east.revenue));
  assert.equal(totals.costs, sum(east.costs));
  assert.equal(totals.profit, sum(east.revenue) - sum(east.costs));
});

test('monthly aggregate for All sums each month across regions', () => {
  const monthly = D.aggregate(DATA, 'All');
  assert.equal(monthly.labels.length, 12);
  for (let i = 0; i < 12; i += 1) {
    const revenue = sum(DATA.regions.map((r) => r.revenue[i]));
    const costs = sum(DATA.regions.map((r) => r.costs[i]));
    assert.equal(monthly.revenue[i], revenue, `revenue month ${i}`);
    assert.equal(monthly.costs[i], costs, `costs month ${i}`);
    assert.equal(monthly.profit[i], revenue - costs, `profit month ${i}`);
  }
});

test('monthly aggregate for one region matches that region', () => {
  const north = DATA.regions.find((r) => r.name === 'North');
  const monthly = D.aggregate(DATA, 'North');
  assert.deepEqual(monthly.revenue, north.revenue);
  assert.deepEqual(monthly.costs, north.costs);
});

test('momGrowth returns the fractional change from previous month to latest', () => {
  assert.equal(D.momGrowth([100, 110]), 0.1);
  assert.equal(D.momGrowth([200, 150]), -0.25);
});

test('momGrowth is null when there is no usable previous month', () => {
  assert.equal(D.momGrowth([0, 5]), null);
  assert.equal(D.momGrowth([42]), null);
  assert.equal(D.momGrowth([]), null);
});

test('growth KPI uses the latest two months of the selection', () => {
  const monthly = D.aggregate(DATA, 'All');
  const last = monthly.revenue[11];
  const prev = monthly.revenue[10];
  assert.equal(D.growth(DATA, 'All'), (last - prev) / prev);
});

test('bestRegion picks the highest profit in the selection', () => {
  const byProfit = DATA.regions
    .map((r) => ({ name: r.name, profit: sum(r.revenue) - sum(r.costs) }))
    .sort((a, b) => b.profit - a.profit);
  const best = D.bestRegion(DATA, 'All');
  assert.equal(best.name, byProfit[0].name);
  assert.equal(best.profit, byProfit[0].profit);
});

test('bestRegion for a single region is that region', () => {
  assert.equal(D.bestRegion(DATA, 'West').name, 'West');
});

test('flatRows gives region x month records, filtered by selection', () => {
  const all = D.flatRows(DATA, 'All');
  assert.equal(all.length, DATA.regions.length * 12);
  const west = D.flatRows(DATA, 'West');
  assert.equal(west.length, 12);
  for (const row of west) {
    assert.equal(row.region, 'West');
    assert.equal(row.profit, row.revenue - row.costs);
  }
  assert.deepEqual(new Set(all.map((r) => r.region)), new Set(REGIONS));
});

test('sortRows sorts by revenue ascending and descending without mutating input', () => {
  const rows = D.flatRows(DATA, 'All');
  const snapshot = rows.map((r) => r.revenue);
  const asc = D.sortRows(rows, 'revenue', 'asc');
  const desc = D.sortRows(rows, 'revenue', 'desc');
  assert.equal(asc.length, rows.length);
  assert.equal(desc.length, rows.length);
  assert.deepEqual(
    [...asc].map((r) => `${r.region}|${r.monthIndex}`).sort(),
    [...rows].map((r) => `${r.region}|${r.monthIndex}`).sort()
  );
  for (let i = 1; i < asc.length; i += 1) {
    assert.ok(asc[i - 1].revenue <= asc[i].revenue);
    assert.ok(desc[i - 1].revenue >= desc[i].revenue);
  }
  assert.deepEqual(rows.map((r) => r.revenue), snapshot);
});

test('sortRows by region is stable within a region (keeps month order)', () => {
  const sorted = D.sortRows(D.flatRows(DATA, 'All'), 'region', 'asc');
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i - 1].region === sorted[i].region) {
      assert.ok(sorted[i - 1].monthIndex < sorted[i].monthIndex);
    } else {
      assert.ok(sorted[i - 1].region < sorted[i].region);
    }
  }
});

test('sortRows by month uses calendar order, descending and ascending', () => {
  const desc = D.sortRows(D.flatRows(DATA, 'All'), 'month', 'desc');
  for (let i = 1; i < desc.length; i += 1) {
    assert.ok(desc[i - 1].monthIndex >= desc[i].monthIndex);
  }
  const asc = D.sortRows(D.flatRows(DATA, 'All'), 'month', 'asc');
  for (let i = 1; i < asc.length; i += 1) {
    assert.ok(asc[i - 1].monthIndex <= asc[i].monthIndex);
  }
});

test('sortRows keeps ties in original order when descending', () => {
  const rows = [
    { region: 'A', monthIndex: 0, revenue: 5, costs: 0, profit: 5 },
    { region: 'B', monthIndex: 0, revenue: 9, costs: 0, profit: 9 },
    { region: 'C', monthIndex: 0, revenue: 5, costs: 0, profit: 5 }
  ];
  const sorted = D.sortRows(rows, 'revenue', 'desc').map((r) => r.region);
  assert.deepEqual(sorted, ['B', 'A', 'C']);
});

test('bestRegion ranks by profit, not revenue', () => {
  const synthetic = {
    months: ['Jan'],
    regions: [
      { name: 'Big', revenue: [1000], costs: [990] },
      { name: 'Lean', revenue: [500], costs: [100] }
    ]
  };
  assert.equal(D.bestRegion(synthetic, 'All').name, 'Lean');
});

test('momGrowth reports zero change as 0', () => {
  assert.equal(D.momGrowth([50, 50]), 0);
});
