import {writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

// This generator does not import any application code. Its expected positions,
// typed group membership, subgroup membership, and totals come from SQL.
const database = new DatabaseSync(':memory:');
const sqlite = database.prepare('SELECT sqlite_version() AS version').get().version;
const number = (key, name = key) => ({key, name, type: 'number'});
const text = (key, name = key) => ({key, name, type: 'text'});
const field = (key, type, name = key) => ({key, name, type});
const example = (domain, columns, rows, extra = {}) => ({domain, columns, rows, ...extra});

const datasets = {
  marketing: example('Synthetic marketing campaign', [
    number('cost', 'Advertising cost'), number('visits', 'Website visits'), number('revenue', 'Revenue'),
    number('conversion', 'Conversion rate'), text('campaign', 'Campaign'), text('annotation', 'Annotation'),
    text('tooltip', 'Tooltip')
  ], [
    [10, 100, 300, 0.03, 'Pine', 'Opening', null],
    [20, 150, 410, 0.04, 'Elm', null, 'Midpoint'],
    [30, 180, 420, 0.05, null, 'New audience', 'Measurement'],
    [40, 200, 540, 0.06, 'Pine', null, null]
  ]),
  finance: example('Synthetic finance allocations', [
    number('budget', 'Budget'), number('actual', 'Actual cost'), number('revenue', 'Revenue'), text('department', 'Department')
  ], [[20, 21, 37, 'A'], [null, 23, 41, 'A'], [25, null, 38, 'B'], [27, 22, null, 'A'], [null, null, null, 'B']]),
  environment: example('Synthetic environmental concentration', [
    {...number('assay', 'Concentration'), unit: 'mg/L', validationPolicy: {nonDetectTokens: ['ND'], detectionLimit: 0.05}},
    text('station', 'Station'), field('time', 'datetime', 'Recorded timestamp'), number('limit', 'Detection limit')
  ], [[1, 'Bay', 1720000000000, 0.05], ['< 0.05', 'Bay', 1720000100000, 0.05],
    ['> 100', 'Delta', 1720000200000, 100], ['ND', 'Delta', 1720000300000, 0.05],
    ['malformed', 'Delta', null, 0.05], [null, 'Bay', null, 0.05]]),
  retail: example('Synthetic retail identifiers', [
    number('quantity', 'Quantity'), field('item', 'mixed', 'Product code'), text('region', 'Region'),
    number('price', 'Price'), text('customer', 'Synthetic customer identifier')
  ], [1, '1', '001', true, 'true', null, 'Missing', 1, true].map((value, index) =>
    [10 + index, value, 'North', 20, 'fictional-'+index])),
  mining: example('Synthetic mining operations', [
    number('grade', 'Ore grade'), number('recovery', 'Recovery'), number('throughput', 'Throughput'),
    text('equipment', 'Equipment'), text('shift', 'Shift')
  ], [
    [0.12, 79, 101, 'a|β', 'x'], [0.16, 81, 104, 'a', 'β|x'],
    [0.14, 76, 109, 'é', 'C'], [0.2, 88, 110, 'e\u0301', 'C'], [0.1, 78, 99, 'a|β', 'x']
  ]),
  projects: example('Synthetic project operations', [
    number('planned', 'Planned duration'), number('actual', 'Actual duration'), number('cost', 'Actual cost'),
    field('time', 'date', 'Transaction date'), number('tie', 'Secondary key'), text('stage', 'Project stage')
  ], [[12, 14, 29, 20003, 1, 'Build'], [9, 8, 15, 20001, 2, 'Plan'],
    [7, 7, 12, 20001, 1, 'Plan'], [20, 24, 45, null, 0, 'Check'],
    [18, 19, 33, 20001, 1, 'Plan'], [13, 15, 24, 20002, 1, 'Build']]),
  manufacturing: example('Synthetic manufacturing subgroups', [
    number('measure', 'Diameter'), text('batch', 'Lot'), text('stage', 'Shift'), number('order', 'Sequence')
  ], [[1, 'A', 'Day', 1], [null, 'A', 'Day', 2], [3, 'B', 'Day', 3], [4, 'A', 'Day', 4],
    [5, 'A', 'Night', 5], [null, 'B', 'Night', 6], [7, 'B', 'Night', 7], [8, null, 'Night', 8],
    [null, 'C', 'Night', 9]]),
  frequency: example('Synthetic represented retail observations', [
    number('quantity', 'Measured value'), field('frequency', 'integer', 'Frequency')
  ], [[10, 2], [20, 3], [30, 1]]),
  weights: example('Synthetic service operations weights', [
    number('wait', 'Wait time'), number('volume', 'Daily volume'), number('weight', 'Analytical weight'),
    text('category', 'Service category'), text('state', 'Appointment status')
  ], [[10, 11, 1, 'Review', 'Arrived'], [20, 12, 2, 'Screen', 'Arrived'], [30, 13, 3, 'Screen', 'Arrived']]),
  weightMissingZero: example('Synthetic service operations with optional weight', [
    number('wait', 'Wait time'), number('volume', 'Daily volume'), number('weight', 'Analytical weight')
  ], [[1, 2, 0], [3, 4, null], [5, 6, 3]]),
  allWeightsZero: example('Synthetic zero-weight input', [
    number('wait', 'Wait time'), number('volume', 'Daily volume'), number('weight', 'Analytical weight')
  ], [[1, 2, 0], [3, 4, 0]]),
  counts: example('Synthetic inspection results', [
    number('defective', 'Defective units'), number('sample', 'Sample size'),
    number('defects', 'Defects observed'), number('exposure', 'Exposure hours')
  ], [[1, 4, 5, 1.5], [6, 5, 4, 2.5], [-1, 8, 4, 0], [2.5, 5, -1, 1.7], [3, 0, 6, 1],
    [null, 3, 4.5, 2], [1, null, 2, null]]),
  empty: example('Empty synthetic source', [number('x'), number('y')], []),
  unavailable: example('All synthetic measurements unavailable', [number('x'), number('y')], [[null, 1], [2, null], [null, null]]),
  history: example('Synthetic project cost versions', [number('before', 'Planned cost'), number('actual', 'Actual cost')],
    [[1, 3], [2, 6], [3, 9]]),
  derived: example('Synthetic derived input', [number('base', 'Base'), number('factor', 'Factor'), text('code', 'Code')],
    [[3, 2, 'B'], [1, 4, 'A'], [2, 8, 'B'], [4, 16, 'A']]),
  lookup: example('Synthetic join lookup', [text('code', 'Lookup code'), number('score', 'Lookup score')], [['A', 2], ['B', 5]])
};

function sqlTable(source) {
  const keys = source.columns.map(column => column.key);
  database.exec('DROP TABLE IF EXISTS source');
  database.exec('CREATE TABLE source (sourceRow INTEGER PRIMARY KEY, '+keys.map(key => '"'+key+'"').join(', ')+')');
  const add = database.prepare('INSERT INTO source VALUES ('+['?', ...keys.map(() => '?')].join(', ')+')');
  source.rows.forEach((row, offset) => add.run(offset+1, ...row.map(value => typeof value === 'boolean' ? +value : value)));
  return query => database.prepare(query).all();
}

const positions = rows => rows.map(row => row.sourceRow);
const nonMissing = keys => keys.map(key => key+' IS NOT NULL').join(' AND ') || '1';
const collect = (key, predicate = '1', order = 'sourceRow') => {
  const rows = sqlTable(datasets[key]);
  return positions(rows('SELECT sourceRow FROM source WHERE '+predicate+' ORDER BY '+order));
};

const pairCases = [
  {id:'A-complete', dataset:'marketing', x:['cost'], y:['revenue'], mode:'one-to-one', policy:'pairwise-complete'},
  {id:'A-explicit-source-range', dataset:'marketing', x:['cost'], y:['revenue'], mode:'one-to-one', policy:'pairwise-complete', range:{offset:1,count:2}},
  {id:'B-pairwise', dataset:'finance', x:['budget','actual'], y:['revenue'], mode:'many-to-one', policy:'pairwise-complete'},
  {id:'B-listwise', dataset:'finance', x:['budget','actual'], y:['revenue'], mode:'many-to-one', policy:'listwise-complete'},
  {id:'C-optional-label-and-tooltip', dataset:'marketing', x:['visits'], y:['conversion'], mode:'one-to-one', policy:'pairwise-complete',
    companions:{group:['campaign'],label:['annotation'],tooltip:['tooltip']}},
  {id:'M-cartesian', dataset:'mining', x:['grade','recovery'], y:['throughput'], mode:'many-to-one', policy:'pairwise-complete'},
  {id:'O-no-source-rows', dataset:'empty', x:['x'], y:['y'], mode:'one-to-one', policy:'pairwise-complete'},
  {id:'O-no-eligible-pair', dataset:'unavailable', x:['x'], y:['y'], mode:'one-to-one', policy:'pairwise-complete'}
];
for (const item of pairCases) {
  const {dataset, x, y, policy, range, companions} = item;
  const group = companions?.group || [];
  const scoped = range ? 'sourceRow BETWEEN '+(range.offset+1)+' AND '+(range.offset+range.count) : '1';
  item.expected = {
    scoped: collect(dataset, scoped),
    pairs: x.flatMap(xKey => y.map(yKey => ({
      x: xKey, y: yKey,
      rows: collect(dataset, scoped+' AND '+nonMissing((policy==='listwise-complete' ? [...x,...y] : [xKey,yKey]).concat(group)))
    })))
  };
}

// Deterministic two-variable property cases use SQL set intersections over all
// three-row missingness patterns. Case selection order is independently checked.
const properties = [];
for (let pattern = 0; pattern < 64; pattern++) {
  const rows = Array.from({length:3}, (_, i) => [
    (pattern & (1 << (2*i))) ? null : i+1, (pattern & (1 << (2*i+1))) ? null : 10+i
  ]);
  properties.push({
    rows,
    eligible: positions(sqlTable(example('Property', [number('x'), number('y')], rows))(
      'SELECT sourceRow FROM source WHERE x IS NOT NULL INTERSECT SELECT sourceRow FROM source WHERE y IS NOT NULL ORDER BY sourceRow'))
  });
}

const groupQueries = [
  {id:'E-typed', dataset:'retail', keys:['item'], values:'quantity', preserve:true},
  {id:'E-excluded-missing', dataset:'retail', keys:['item'], values:'quantity'},
  {id:'F-compound', dataset:'mining', keys:['equipment','shift'], values:'grade'}
];
for (const query of groupQueries) {
  const input = datasets[query.dataset];
  const select = sqlTable(input);
  const keyed = query.id.startsWith('E') ?
    input.rows.map((row, offset) => {
      const member = row[1];
      return [offset+1, member === null ? 'missing' : typeof member, member === null ? null : JSON.stringify(member)];
    }) : null;
  if (keyed) {
    database.exec('DROP TABLE IF EXISTS category; CREATE TABLE category(sourceRow INTEGER PRIMARY KEY, class TEXT, payload TEXT)');
    const insert = database.prepare('INSERT INTO category VALUES (?,?,?)');
    keyed.forEach(row => insert.run(...row));
  }
  const membership = keyed ?
    select('SELECT group_concat(sourceRow) AS members FROM (SELECT * FROM category ORDER BY sourceRow) '+
      (query.preserve ? '' : "WHERE class <> 'missing' ")+'GROUP BY class,payload ORDER BY min(sourceRow)') :
    select('SELECT group_concat(sourceRow) AS members FROM (SELECT * FROM source ORDER BY sourceRow) GROUP BY '+
      query.keys.join(',')+' ORDER BY min(sourceRow)');
  query.expected = membership.map(group => group.members.split(',').map(Number));
}

const order = {
  primary: collect('projects', 'time IS NOT NULL', 'time,sourceRow'),
  secondary: collect('projects', 'time IS NOT NULL', 'time,tie,sourceRow'),
  reverse: collect('projects', 'time IS NOT NULL', 'time DESC,tie DESC,sourceRow')
};
const subgroupSource = sqlTable(datasets.manufacturing);
const list = value => value ? value.split(',').map(Number) : [];
const subgroupRows = row => ({members:list(row.members), eligible:list(row.eligible)});
const subgroups = {
  fixed: subgroupSource('SELECT group_concat(sourceRow) AS members, '+
    'group_concat(CASE WHEN measure IS NOT NULL THEN sourceRow END) AS eligible FROM ('+
    'SELECT *, (row_number() OVER(PARTITION BY stage ORDER BY sourceRow)-1)/2 AS slot FROM source ORDER BY sourceRow' +
    ') GROUP BY stage,slot ORDER BY min(sourceRow)').map(subgroupRows),
  runs: subgroupSource('WITH marked AS (SELECT *, CASE WHEN lag(batch) OVER(ORDER BY sourceRow) IS batch '+
    'AND lag(stage) OVER(ORDER BY sourceRow) IS stage THEN 0 ELSE 1 END AS begins FROM source), numbered AS ('+
    'SELECT *, sum(begins) OVER(ORDER BY sourceRow) AS run FROM marked ORDER BY sourceRow) '+
    'SELECT group_concat(sourceRow) AS members, group_concat(CASE WHEN measure IS NOT NULL THEN sourceRow END) AS eligible '+
    'FROM numbered WHERE batch IS NOT NULL GROUP BY run ORDER BY min(sourceRow)').map(subgroupRows)
};

const reduce = (source, values, weights) => sqlTable(datasets[source])(
  'SELECT count(*) AS sourceRows, sum('+weights+') AS denominator, sum('+values+'*'+weights+') AS numerator, '+
  '1.0*sum('+values+'*'+weights+')/sum('+weights+') AS mean, min('+values+') AS min, max('+values+') AS max, '+
  'sum('+values+') AS sum FROM source WHERE '+nonMissing([values,weights]))[0];
const totals = {
  frequency:reduce('frequency','quantity','frequency'),
  weights:reduce('weights','wait','weight'),
  weightMissingZero:reduce('weightMissingZero','wait','weight'),
  allWeightsZero:reduce('allWeightsZero','wait','weight')
};
const counts = {
  binomial:collect('counts', 'defective=CAST(defective AS INTEGER) AND defective>=0 AND sample=CAST(sample AS INTEGER) AND sample>0 AND defective<=sample'),
  exposure:collect('counts', 'defects=CAST(defects AS INTEGER) AND defects>=0 AND exposure>0')
};
const original = sqlTable(datasets.derived);
const derived = {
  filtered:original('SELECT base FROM source WHERE base>=2 ORDER BY sourceRow').map(row => row.base),
  sorted:original('SELECT base FROM source ORDER BY base,sourceRow').map(row => row.base),
  calculated:original('SELECT base*factor AS result FROM source ORDER BY sourceRow').map(row => row.result),
  aggregate:original('SELECT code,sum(base) AS result FROM source GROUP BY code ORDER BY min(sourceRow)').map(row => [row.code,row.result])
};
const derivedLineage = {
  filtered:positions(original('SELECT sourceRow FROM source WHERE base>=2 ORDER BY sourceRow')).map(row=>[[row-1]]),
  sorted:positions(original('SELECT sourceRow FROM source ORDER BY base,sourceRow')).map(row=>[[row-1]]),
  calculated:positions(original('SELECT sourceRow FROM source ORDER BY sourceRow')).map(row=>[[row-1]]),
  aggregate:original('SELECT group_concat(sourceRow) AS members FROM (SELECT * FROM source ORDER BY sourceRow) GROUP BY code ORDER BY min(sourceRow)')
    .map(row=>[list(row.members).map(position=>position-1)])
};
database.exec("CREATE TABLE lookup(code TEXT, score INTEGER); INSERT INTO lookup VALUES ('A',2),('B',5)");
derived.joined = original('SELECT base,score FROM source INNER JOIN lookup ON source.code=lookup.code ORDER BY sourceRow').map(row => [row.base,row.score]);
derivedLineage.joined = original('SELECT sourceRow,lookup.rowid AS rightRow FROM source INNER JOIN lookup ON source.code=lookup.code ORDER BY sourceRow')
  .map(row=>[[row.sourceRow-1],[row.rightRow-1]]);

const payload = {
  oracle: {sqlite},
  datasets, pairCases, groupQueries, order, subgroups, totals, counts, derived, derivedLineage, properties,
  censoring: {
    kept:[1], preserved:[1,2,3,4],
    states:['valid','censored','censored','censored'],
    limits:[null,0.05,100,0.05]
  }
};
const output = process.argv[2];
const generated = JSON.stringify(payload)+'\n';
if (output) writeFileSync(output, generated);
else process.stdout.write(generated);
