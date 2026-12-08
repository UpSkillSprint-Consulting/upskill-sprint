import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';

const fixture = JSON.parse(await readFile(new URL('../../tests/fixtures/pyplot-reference/phase19-r.json', import.meta.url)));
const db = new DatabaseSync(':memory:');
let comparisons = 0;
function equal(actual, expected, name) {
  assert.deepEqual(actual, expected, name);
  comparisons++;
}

db.exec('CREATE TABLE variables(role TEXT, position INTEGER, id TEXT); CREATE TABLE observations(row INTEGER, field TEXT, state TEXT)');
const insertVariable = db.prepare('INSERT INTO variables VALUES (?, ?, ?)');
const insertObservation = db.prepare('INSERT INTO observations VALUES (?, ?, ?)');
for (const input of fixture.pairingCases) {
  if (input.expected.error || input.mode === 'custom') continue;
  db.exec('DELETE FROM variables');
  for (const role of ['x', 'y', 'measurement']) {
    for (const [position, id] of (input[role] ?? []).entries()) insertVariable.run(role, position, id);
  }
  const query = input.mode === 'symmetric'
    ? "SELECT l.id AS x,r.id AS y FROM variables l JOIN variables r ON l.position<r.position WHERE l.role='measurement' AND r.role='measurement'"
    : "SELECT l.id AS x,r.id AS y FROM variables l CROSS JOIN variables r WHERE l.role='x' AND r.role='y'"
      + (input.mode === 'corresponding' ? ' AND l.position=r.position' : '');
  const actual = db.prepare(query + ' ORDER BY l.position,r.position').all().map(row => ({...row}));
  equal(actual.length, input.expected.pairCount, input.id + ' count');
  for (const [index, expected] of input.expected.pairs.entries()) equal(actual[index], expected, input.id + ' position ' + index);
}

const fixtures = new Map(fixture.datasets.map(dataset => [dataset.id, dataset]));
const exclusions = new Map([['censored', 4], ['invalid', 3], ['unresolved', 2], ['missing', 1], ['valid', 0]]);
const companionRoles = new Set(['group', 'size', 'facet', 'facetRow', 'facetColumn']);
for (const input of fixture.eligibilityCases) {
  const dataset = fixtures.get(input.dataset);
  db.exec('DELETE FROM observations');
  db.exec('BEGIN');
  for (const [field, observations] of Object.entries(dataset.states)) {
    for (const [index, state] of [].concat(observations).entries()) insertObservation.run(index, field, state);
  }
  db.exec('COMMIT');
  for (const expected of input.expected.pairs) {
    const fields = input.policy === 'listwise'
      ? Object.values(input.roles).flat()
      : [expected.x, expected.y, ...Object.entries(input.roles).filter(([role]) => companionRoles.has(role)).flatMap(([, ids]) => ids)];
    const actual = db.prepare(`SELECT row, MAX(CASE state WHEN 'censored' THEN 4 WHEN 'invalid' THEN 3
      WHEN 'unresolved' THEN 2 WHEN 'missing' THEN 1 ELSE 0 END) AS reason
      FROM observations WHERE field IN (${fields.map(() => '?').join(',')})
      GROUP BY row ORDER BY row`).all(...fields);
    equal(actual.filter(row => row.reason === 0).map(row => row.row), expected.rowIndices, input.id + ' aligned rows');
    for (const [state, count] of Object.entries(expected.counts)) {
      equal(actual.filter(row => row.reason === exclusions.get(state)).length, count, input.id + ' ' + state);
    }
  }
}
console.log(JSON.stringify({sqlite: db.prepare('SELECT sqlite_version() AS version').get().version, comparisons}));
db.close();
