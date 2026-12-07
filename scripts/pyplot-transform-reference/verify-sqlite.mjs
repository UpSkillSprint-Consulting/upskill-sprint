import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const fixture = JSON.parse(readFileSync(
  new URL('../../tests/fixtures/pyplot-reference/phase18-r.json', import.meta.url), 'utf8'));
const expected = Object.fromEntries(fixture.cases.map(item => [item.id, item.expected]));
const data = new Map(fixture.datasets.map(dataset => [dataset.id, dataset]));
const connection = new DatabaseSync(':memory:');
const records = statement => connection.prepare(statement).all();
let comparisons = 0;

function equal(actual, reference, label) {
  assert.deepEqual(actual, reference, label);
  function count(value) {
    return Array.isArray(value) ? value.reduce((total, item) => total + count(item), 0) : 1;
  }
  comparisons += count(reference);
}

function table(datasetId, tableName, fields) {
  const source = data.get(datasetId);
  connection.exec('CREATE TABLE ' + tableName + ' (i INTEGER PRIMARY KEY, ' +
    fields.map(([, alias, type]) => alias + ' ' + type).join(', ') + ') STRICT');
  const columns = fields.map(([name]) => source.columns.findIndex(column => column.name === name));
  const insert = connection.prepare('INSERT INTO ' + tableName + ' VALUES (' +
    Array(columns.length + 1).fill('?').join(',') + ')');
  source.rows.forEach((row, index) => insert.run(index, ...columns.map(column => row[column])));
}

try {
  const keys = [['CustomerKey', 'customer', 'TEXT'], ['ProductKey', 'product', 'TEXT']];
  table('retail', 'orders', keys);
  table('retail_lookup', 'lookup', keys);
  const on = 'l.customer = r.customer COLLATE BINARY AND l.product = r.product COLLATE BINARY';
  const joins = {
    inner: 'INNER JOIN',
    left: 'LEFT JOIN',
    right: 'RIGHT JOIN',
    full: 'FULL OUTER JOIN'
  };
  for (const [kind, operator] of Object.entries(joins)) {
    const order = kind === 'right' ? 'r.i, l.i NULLS LAST' : 'l.i NULLS LAST, r.i';
    const rows = records('SELECT l.i AS a, r.i AS b FROM orders AS l ' +
      operator + ' lookup AS r ON ' + on + ' ORDER BY ' + order);
    equal(rows.length, expected['join_' + kind].rowCount, kind + ' row count');
    equal(rows.map(({a, b}) => [a, b]), expected['join_' + kind].sourceRows, kind + ' row map');
  }
  for (const kind of ['semi', 'anti']) {
    const rows = records('SELECT l.i AS a FROM orders AS l WHERE ' +
      (kind === 'anti' ? 'NOT ' : '') + 'EXISTS (SELECT 1 FROM lookup AS r WHERE ' + on + ') ORDER BY l.i');
    equal(rows.length, expected['join_' + kind].rowCount, kind + ' row count');
    equal(rows.map(({a}) => [a, null]), expected['join_' + kind].sourceRows, kind + ' row map');
  }
  const matchingKeys = records('SELECT DISTINCT l.customer, l.product ' +
    'FROM orders AS l JOIN lookup AS r ON ' + on);
  const unmatchedRight = records('SELECT r.i FROM lookup AS r WHERE NOT EXISTS ' +
    '(SELECT 1 FROM orders AS l WHERE ' + on + ')');
  equal(matchingKeys.length, expected.join_inner.matchedKeyCount, 'matched key count');
  equal(unmatchedRight.length, expected.join_right.unmatchedRight, 'right unmatched count');
  equal(expected.join_anti.rowCount, expected.join_left.unmatchedLeft, 'left unmatched count');

  table('marketing', 'campaigns', [
    ['Department', 'department', 'TEXT'], ['Revenue', 'revenue', 'REAL'], ['Campaign', 'campaign', 'TEXT']
  ]);
  for (const [id, predicate] of [
    ['filter_marketing_threshold', "department = 'Marketing' AND revenue >= 10000"],
    ['filter_marketing_groups', "(department = 'Marketing' AND revenue >= 10000) OR " +
      "(department = 'Engineering' AND substr(campaign, 1, 1) = 'A')"]
  ]) {
    const retained = records('SELECT i FROM campaigns WHERE (' + predicate + ') ORDER BY i');
    const unknown = records('SELECT count(*) AS n FROM campaigns WHERE (' + predicate + ') IS NULL');
    equal(retained.map(row => row.i), expected[id].sourceRows, id + ' rows');
    equal(unknown[0].n, expected[id].unknown, id + ' unknown count');
  }

  table('manufacturing', 'measurements', [['Measurement', 'value', 'REAL'], ['Machine', 'machine', 'TEXT']]);
  const sorted = records('SELECT i FROM measurements ORDER BY value DESC NULLS LAST, machine COLLATE BINARY, i');
  equal(sorted.map(row => row.i), expected.sort_multikey_null_last.sourceRows, 'stable multi-key sort');
  for (const [kind, expression] of [
    ['min', 'rank()'], ['dense', 'dense_rank()'], ['ordinal', 'row_number()']
  ]) {
    const rows = records('SELECT value, ' + expression + ' OVER (ORDER BY value NULLS LAST' +
      (kind === 'ordinal' ? ', i' : '') + ') AS position FROM measurements ORDER BY i');
    equal(rows.map(row => row.value === null ? null : row.position), expected['rank_' + kind].values,
      kind + ' ranks');
  }

  table('finance', 'accounting', [['Department', 'department', 'TEXT'], ['Revenue', 'revenue', 'REAL']]);
  const aggregates = records('SELECT department, count(*) AS rows, count(revenue) AS valid, ' +
    'count(*) - count(revenue) AS missing, count(DISTINCT revenue) AS distinct_count, ' +
    'sum(revenue) AS total, avg(revenue) AS average, min(revenue) AS minimum, max(revenue) AS maximum ' +
    'FROM accounting WHERE department IS NOT NULL GROUP BY department ORDER BY min(i)');
  for (const [i, group] of expected.aggregate_finance.groups.entries()) {
    const out = aggregates[i];
    equal([out.department, out.rows, out.valid, out.missing, out.distinct_count,
      out.total, out.average, out.minimum, out.maximum],
    [group.group, group.rowCount, group.validCount, group.missingCount, group.distinctCount,
      group.sum, group.mean, group.min, group.max], 'financial group ' + i);
  }
  const version = records('SELECT sqlite_version() AS version')[0].version;
  console.log(JSON.stringify({environment: 'SQLite', version, fixtureCases: fixture.cases.length, comparisons, divergences: 0}));
} finally {
  connection.close();
}
