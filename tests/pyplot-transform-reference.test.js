const {test} = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./fixtures/pyplot-reference/phase18-r.json');

const worker = import('../pyplot/core/worker-service.mjs');
const datasets = new Map(fixture.datasets.map(data => [data.id, data]));
const pin = ({id, version}) => ({datasetId: id, version});
const literal = value => ({type: 'literal', value});
const field = columnId => ({type: 'column', columnId});
const call = (name, ...args) => ({type: 'call', name, args});
const condition = (columnId, operator, value) => ({
  type: 'comparison', columnId, operator, ...(value === undefined ? {} : {value})
});
const mathNames = {sample: 'sampleZ', population: 'populationZ', boxCoxZero: 'boxCox', yeoJohnsonTwo: 'yeoJohnson'};
const orderedNames = {diff: 'difference', pct: 'percentage', cumSum: 'sum', cumCount: 'count'};
const metrics = [
  ['rowCount', 'count'], ['validCount', 'valid'], ['missingCount', 'missing'], ['invalidCount', 'invalid'],
  ['distinctCount', 'distinct'], ['sum', 'sum'], ['mean', 'mean'], ['median', 'median'], ['min', 'min'], ['max', 'max'],
  ['range', 'range'], ['sampleSD', 'sampleSD'], ['populationSD', 'populationSD'], ['sampleVariance', 'sampleVariance'],
  ['populationVariance', 'populationVariance'], ['standardError', 'standardError'], ['percentile90', 'percentile'], ['iqr', 'iqr']
];

function createComparison() {
  const totals = {cases: 0, exact: 0, numeric: 0, maxAbsoluteError: 0, maxRelativeError: 0};
  const numericMetric = (actual, expected, label, dimensionless = false) => {
    if (typeof expected !== 'number') return exact(actual, expected, label);
    assert.equal(typeof actual, 'number', label);
    const error = Math.abs(actual - expected);
    const tolerance = fixture.generator.tolerance;
    const floor = dimensionless ? tolerance.dimensionlessAbsolute : tolerance.physicalAbsolute;
    assert.ok(Number.isFinite(actual) && error <= floor + tolerance.relative * Math.abs(expected),
      label + ' expected ' + expected + ' received ' + actual);
    totals.numeric++;
    totals.maxAbsoluteError = Math.max(totals.maxAbsoluteError, error);
    if (expected) totals.maxRelativeError = Math.max(totals.maxRelativeError, error / Math.abs(expected));
  };
  function exact(actual, expected, label) {
    assert.deepEqual(actual, expected, label);
    const size = value => Array.isArray(value) ? value.reduce((count, item) => count + size(item), 0) : 1;
    totals.exact += size(expected);
  }
  function array(actual, expected, label, numeric = false, dimensionless = false) {
    exact(actual.length, expected.length, label + ' length');
    for (const [i, value] of expected.entries()) {
      if (numeric) numericMetric(actual[i], value, label + '[' + i + ']', dimensionless);
      else exact(actual[i], value, label + '[' + i + ']');
    }
  }
  return {totals, exact, array, numericMetric};
}

function configure(item, id, sources) {
  const p = item.parameters;
  const valueId = p.column ? id(p.column) : null;
  const outputName = 'Calculated';
  const orderKeys = p.order ? [{columnId: id(p.order)}] : undefined;
  switch (item.family) {
    case 'filter': {
      if (p.column) return ['filter', {predicate: condition(valueId, 'censored')}];
      const threshold = {type: 'and', children: [
        condition(id('Department'), 'eq', 'Marketing'),
        condition(id('Revenue'), 'gte', p.minimum ?? 10000)
      ]};
      const predicate = p.secondDepartment ? {type: 'or', children: [threshold, {
        type: 'and', children: [
          condition(id('Department'), 'eq', p.secondDepartment),
          condition(id('Campaign'), 'startsWith', p.prefix)
        ]
      }]} : threshold;
      return ['filter', {predicate}];
    }
    case 'missing': return ['removeMissing', {columnIds: [valueId], mode: p.method}];
    case 'sort': return ['sort', {keys: p.columns.map((name, i) => ({
      columnId: id(name), direction: p.directions[i] === 'descending' ? 'desc' : 'asc', missing: p.missing
    }))}];
    case 'rank': return ['rank', {outputName, mode: p.method,
      ...(p.method === 'sequence' ? {} : {keys: [{columnId: valueId}]})}];
    case 'select': return ['columns', {action: 'keep', columnIds: p.columns.map(name => id(name))}];
    case 'convert': return ['convert', {columnId: valueId, type: p.outputType, outputName}];
    case 'calculate': {
      if (p.functionName) return ['calculate', {
        expression: call(p.functionName.toLowerCase(), field(valueId)), type: 'integer', outputName
      }];
      if (p.numerator) return ['calculate', {expression: call('divide',
        field(id(p.numerator)), field(id(p.denominator))), type: 'number', outputName}];
      return ['calculate', {expression: call('if',
        call('gt', field(id(p.actual)), field(id(p.planned))), literal('Over budget'), literal('Within budget')),
        type: 'text', outputName}];
    }
    case 'impute': {
      const method = p.method.replace(/^group/, '').toLowerCase();
      return ['impute', {columnId: valueId, outputName, indicator: 'Was imputed', method,
        ...(p.constant == null ? {} : {value: p.constant}),
        ...(p.group == null ? {} : {groupIds: [id(p.group)]}),
        ...(p.order ? {keys: orderKeys} : {}),
        ...(method === 'linear' ? {coordinateId: id(p.order)} : {})}];
    }
    case 'recode': {
      const mappings = p.typed ? sources[0].rows.flatMap(([from], i) =>
        from === null ? [] : [{from, to: item.expected.values[i]}]) :
        Object.entries(p.map).map(([from, to]) => ({from, to}));
      return ['recode', {columnId: valueId, outputName, type: 'text', mappings}];
    }
    case 'bin': return ['bin', {columnId: valueId, outputName,
      method: p.method === 'fixed' ? 'boundaries' : p.method,
      ...(p.boundaries ? {boundaries: p.boundaries} : {count: p.bins})}];
    case 'scale':
    case 'math': {
      const amount = p.power ?? p.offset ?? p.factor ?? p.lambda;
      return ['math', {columnId: valueId, outputName, method: mathNames[p.method] ?? p.method,
        ...(amount === undefined ? {} : {amount}),
        ...(p.upper === undefined ? {} : {lower: p.lower, upper: p.upper})}];
    }
    case 'ordered': return ['ordered', {columnId: valueId, outputName, method: orderedNames[p.method] ?? p.method,
      keys: orderKeys, groupIds: [id(p.group)]}];
    case 'reshape':
      if (p.values) return ['stack', {idIds: p.ids.map(name => id(name)), valueIds: p.values.map(name => id(name)),
        valueName: p.value, labelName: p.header}];
      return ['pivot', {idIds: p.ids.map(name => id(name)), keyId: id(p.header), valueId: id(p.value),
        policy: p.aggregation ?? 'reject'}];
    case 'join': return ['join', {kind: p.method, leftKeys: p.leftKeys.map(name => id(name)),
      rightKeys: p.rightKeys.map(name => id(name, 1)), missingMatch: p.missingMatch}];
    case 'append': return ['append', {by: 'position'}];
    case 'aggregate': return ['aggregate', {
      groupIds: p.by.map(name => id(name)), includeMissing: p.missingGroup !== 'exclude',
      metrics: metrics.map(([name, method]) => ({name, method,
        ...(method === 'count' ? {} : {columnId: id(p.value)}),
        ...(method === 'percentile' ? {probability: p.percentile} : {})
      }))
    }];
    case 'rejection':
      return ['pivot', {idIds: [id('Product')], keyId: id('Month'), valueId: id('Sales'), policy: p.aggregation ?? 'sum'}];
    default: assert.fail('Unrecognized reference family ' + item.family);
  }
}

function rowsOf(dispatch, selected, count) {
  if (!count) return [];
  const page = dispatch('range', {...selected, limit: count});
  return Array.from({length: count}, (_, i) => page.columns.map(column => column.values[i]));
}

function compareBinning(item, actual, compare) {
  const {boundaries, membership} = item.expected;
  compare.exact(actual.length, membership.length, 'bin row count');
  for (const [i, index] of membership.entries()) {
    if (index === null) compare.exact(actual[i], null, 'ineligible bin at row ' + i);
    else {
      const label = actual[i];
      assert.equal(typeof label, 'string');
      assert.ok(label.startsWith('[') && label.includes(', '), 'expected explicit interval');
      const [lower, upper] = label.slice(1, -1).split(', ').map(Number);
      compare.numericMetric(lower, boundaries[index], 'bin lower bound');
      compare.numericMetric(upper, boundaries[index + 1], 'bin upper bound');
      compare.exact(label.at(-1), index === boundaries.length - 2 ? ']' : ')', 'bin boundary inclusion');
    }
  }
}

async function runCase(item, compare) {
  const {createWorkerService} = await worker;
  const dispatch = createWorkerService();
  let sources = item.datasets.map(id => datasets.get(id));
  if (item.id === 'pivot_width_preflight') {
    const {rows, groups, categories} = item.parameters.dimensions;
    sources = [{...sources[0], rows: Array.from({length: rows}, (_, i) =>
      ['product-' + (i % groups), 'category-' + (i % categories), i])}];
  }
  const snapshots = sources.map((source, i) => dispatch('register', {input: {
    name: source.id + ' source ' + i, source: {kind: 'sample'}, columns: source.columns, rows: source.rows
  }}));
  const id = (name, slot = 0) => {
    const actual = snapshots[slot].columns.find(column => column.name === name)?.id;
    assert.ok(actual, 'Oracle column exists for ' + name);
    return actual;
  };
  const [operation, parameters] = configure(item, id, sources);
  const sourcePins = snapshots.map(pin);
  const specification = {schemaVersion: 1, operation, sourcePins, parameters, output: {name: 'Reference derived output'}};
  const request = {action: 'preview', specification};
  const {exact, array, numericMetric} = compare;
  if (item.family === 'rejection') {
    await assert.rejects(dispatch('transform', request), {
      code: item.id === 'pivot_width_preflight' ? 'DATASET_LIMIT' : 'TRANSFORMATION_DOMAIN'
    });
    exact(dispatch('list').datasets.length, snapshots.length, 'failure leaves registry unchanged');
    compare.totals.cases++;
    return;
  }
  const preview = await dispatch('transform', request);
  exact(preview.status, 'preview', 'preview status');
  exact(dispatch('list').datasets.length, snapshots.length, 'preview is read-only');
  const commit = await dispatch('transform', {action: 'execute', token: preview.token, confirmed: true,
    acceptExpansion: true, requestKey: 'phase18_reference_' + item.id});
  exact(commit.status, 'committed', 'commit status');
  exact(commit.output, preview.output, 'preview and commit dimensions');
  const rows = rowsOf(dispatch, commit.outputPin, commit.output.rows);
  exact(preview.resultRows, rows.slice(0, 12).map(row => row.slice(0, 24)), 'preview and commit values');
  const lineage = row => dispatch('transform', {action: 'lineage', pin: commit.outputPin, row});
  const expected = item.expected;
  const numericValues = item.comparison === 'numerical';
  if (expected.rowCount !== undefined) exact(commit.output.rows, expected.rowCount, 'output row count');
  if (expected.columns) {
    const schema = preview.schema.map(column => column.name);
    exact(schema, expected.columns, 'output column names');
  }
  if (expected.rows) exact(rows, expected.rows, 'exact output cells');
  if (expected.values) {
    const outputColumn = rows[0].length - (expected.indicator ? 2 : 1);
    const values = rows.map(row => row[outputColumn]);
    const dimensionless = item.family === 'calculate' ||
      (item.family === 'scale' && item.parameters.method !== 'center' && item.parameters.upper === undefined);
    array(values, expected.values, 'derived values', numericValues, dimensionless);
  }
  if (expected.indicator) exact(rows.map(row => row.at(-1)), expected.indicator, 'imputation indicator');
  if (expected.membership) {
    compareBinning(item, rows.map(row => row.at(-1)), compare);
    exact(preview.details.actualBins, expected.actualBins, 'actual bin count');
    array(preview.details.boundaries, expected.boundaries, 'reported bin boundaries', true);
  }
  if (expected.unknown !== undefined)
    exact(preview.details.unknownRows, expected.unknown, 'unknown predicate outcomes');
  if (expected.removed !== undefined)
    exact(preview.statistics.excludedRows, expected.removed, 'removed row count');
  if (expected.outputType !== undefined)
    exact(preview.schema.at(-1).type, expected.outputType, 'declared output type');
  if (expected.sourceRows) {
    exact(rows.length, expected.sourceRows.length, 'lineage row count');
    for (const [row, source] of expected.sourceRows.entries()) {
      const result = await lineage(row);
      const mapping = result.sources.map(item => item.members[0]?.rowIndex ?? null);
      exact(Array.isArray(source) ? mapping : mapping[0], source, 'source row mapping ' + row);
      if (expected.sourceColumns) {
        const originalId = snapshots[0].columns[expected.sourceColumns[row]].id;
        exact(result.sources[0].members[0].columnId, originalId, 'stacked source column ' + row);
      }
    }
  }
  if (item.family === 'join') {
    exact(preview.details.matchedKeys, expected.matchedKeyCount, 'matched keys');
    for (const key of ['unmatchedLeft', 'unmatchedRight', 'cardinality'])
      exact(preview.details[key], expected[key], key);
  }
  if (expected.groups) {
    exact(rows.length, expected.groups.length, 'aggregate group count');
    for (const [row, group] of expected.groups.entries()) {
      exact(rows[row][0], group.group, 'group key in first encounter order');
      for (const [column, [metric]] of metrics.entries()) {
        const actual = rows[row][column + 1];
        if (metric.endsWith('Count') || ['min', 'max'].includes(metric))
          exact(actual, group[metric], metric);
        else numericMetric(actual, group[metric], metric);
      }
      const result = await lineage(row);
      exact(result.sources[0].members.map(item => item.rowIndex), group.sourceRows, 'group membership');
    }
  }
  for (const [i, source] of sources.entries())
    exact(rowsOf(dispatch, sourcePins[i], source.rows.length), source.rows, 'original source values preserved');
  compare.totals.cases++;
}

for (const family of new Set(fixture.cases.map(item => item.family))) {
  test('Phase 1.8 R reference through worker: ' + family, async context => {
    const compare = createComparison();
    for (const item of fixture.cases.filter(item => item.family === family)) {
      await context.test(item.id, async () => runCase(item, compare));
    }
    context.diagnostic(JSON.stringify({reference: fixture.generator.version, family, ...compare.totals}));
  });
}

test('independent join audit distinguishes unmatched duplicate keys from join cardinality', async () => {
  const {createWorkerService} = await worker;
  const dispatch = createWorkerService();
  const fixtures = [['A', 'A', 'C'], ['B', 'B', 'C']];
  const sources = fixtures.map((keys, index) => dispatch('register', {input: {
    name: 'Unmatched multiplicity ' + index, source: {kind: 'sample'},
    columns: [{name: 'Key', type: 'text'}], rows: keys.map(key => [key])
  }}));
  const preview = await dispatch('transform', {action: 'preview', specification: {
    schemaVersion: 1, operation: 'join', sourcePins: sources.map(pin),
    parameters: {leftKeys: [sources[0].columns[0].id], rightKeys: [sources[1].columns[0].id]},
    output: {name: 'Only common key'}
  }});
  assert.deepEqual(preview.resultRows, [['C', 'C']]);
  assert.equal(preview.details.cardinality, 'one-to-one');
  assert.equal(preview.details.duplicateLeft, 1);
  assert.equal(preview.details.duplicateRight, 1);
  assert.equal(preview.warnings.includes('MANY_TO_MANY'), false);
});
