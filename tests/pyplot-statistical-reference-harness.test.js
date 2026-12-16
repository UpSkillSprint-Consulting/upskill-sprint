const assert = require('node:assert/strict');
const { test } = require('node:test');
const references = require('./fixtures/pyplot-reference/phase17-r.json');

const worker = import('../pyplot/core/worker-service.mjs');
const referenceTools = import('./helpers/pyplot-statistical-reference.mjs');
const summaryFields = [
  'min', 'max', 'sum', 'mean', 'populationVariance', 'sampleVariance',
  'populationStdDev', 'sampleStdDev',
];
const referenceProbabilities = [.01, .05, .1, .25, .5, .75, .9, .95, .99];

async function referenceWorker() {
  const { createWorkerService } = await worker;
  const dispatch = createWorkerService();
  return {
    register(name, rows, columnNames = ['Measurement']) {
      return dispatch('register', { input: {
        name, source: {kind: 'sample'}, rows,
        columns: columnNames.map(name => ({name, type: 'number'})),
      } });
    },
    run(dataset, method, options, selection) {
      const [x, y] = dataset.columns;
      return dispatch('statisticalComputation', {
        schemaVersion: 1, method, methodVersion: 1, options, selection,
        source: {
          datasetId: dataset.id, version: dataset.version, datasetSchemaVersion: dataset.schemaVersion,
          ...(method === 'paired-alignment' ? {xColumnId: x.id, yColumnId: y.id} : {columnId: x.id}),
        },
      });
    },
  };
}

const singleColumn = values => Array.from(values, value => [value]);

test('histogram-only computation preserves full-profile bins and warnings for a pinned range', async () => {
  const {createWorkerService} = await worker;
  const dispatch = createWorkerService();
  for (const values of [[9, -0, 0, null, -1, 1, 9], [9, 1, 1 + Number.EPSILON, 9], [9, null, null, 9]]) {
    const dataset = dispatch('register', {input: {name:'Measurements', source:{kind:'sample'},
      columns:[{name:'Value', type:'number'}], rows:singleColumn(values)}});
    const columnId = dataset.columns[0].id;
    const selection = {start:1, end:values.length-1};
    const histogram = await dispatch('statisticalComputation', {schemaVersion:1, method:'histogram', methodVersion:1,
      source:{datasetId:dataset.id, version:1, datasetSchemaVersion:dataset.schemaVersion, columnId},
      selection, options:{bins:8}});
    const full = await dispatch('statisticalProfile', {datasetId:dataset.id, version:1, columnIds:[columnId], selection, bins:8});
    const column = full.columns[0];
    assert.deepEqual(histogram.result.histogram, column.profile.histogram ?? {method:null, bins:[], reason:'NO_ELIGIBLE_OBSERVATIONS'});
    assert.deepEqual(histogram.warnings, column.warnings);
    assert.equal(histogram.observations.included, column.eligible);
    assert.equal(histogram.observations.excluded.missing, column.counts.missing);
    assert.equal(column.profile.metrics.count.value, column.eligible);
  }
});

test('reference policies reject numerical drift in exact fields and enforce near-zero tolerances', async () => {
  const {createReferenceHarness} = await referenceTools;
  const harness = createReferenceHarness();
  harness.compare('quantiles', 'estimate', 8 * Number.MIN_VALUE, 0, 'allowed subnormal tolerance');
  assert.throws(() => harness.compare('quantiles', 'estimate', 9 * Number.MIN_VALUE, 0, 'outside near-zero tolerance'));
  assert.throws(() => harness.compare('summary', 'min', 1 + Number.EPSILON, 1, 'minimum must be exact'));
  assert.throws(() => harness.compare('histogram', 'count', 11, 10, 'membership must be exact'));
  assert.throws(() => harness.compare('summary', 'unregistered-field', 1, 1, 'unknown field'), /Missing independent comparison policy/);
});

function compareEmpirical(harness, empirical, values, label) {
  assert.equal(empirical.exactAtReportedThresholds, true, label);
  assert.ok(empirical.steps.length <= 21, label);
  if (!values.length) {
    assert.deepEqual(empirical.steps, [], label);
    assert.equal(empirical.reason, 'NO_ELIGIBLE_OBSERVATIONS', label);
    return;
  }
  assert.ok(empirical.steps.length > 0, label);
  let previousThreshold = -Infinity;
  let previousCount = 0;
  for (const {value, count, proportion} of empirical.steps) {
    const referenceThreshold = values.find(observation => Object.is(observation, value));
    harness.compare('empirical-distribution', 'threshold', value, referenceThreshold, label);
    const expectedCount = values.reduce((sum, observation) => sum + Number(observation <= value), 0);
    harness.compare('empirical-distribution', 'count', count, expectedCount, label);
    harness.compare('empirical-distribution', 'proportion', proportion, expectedCount / values.length, label);
    assert.ok(value > previousThreshold && count > previousCount, label + ' thresholds and counts must increase');
    previousThreshold = value;
    previousCount = count;
  }
  harness.compare('empirical-distribution', 'count', previousCount, values.length, label + ' terminal count');
}

test('worker summaries, quantiles, bins and empirical steps match independent references', async t => {
  const [{createReferenceHarness, fixtureData}, api] = await Promise.all([referenceTools, referenceWorker()]);
  const harness = createReferenceHarness();
  for (const fixture of references.numeric) {
    const values = fixtureData(fixture);
    const dataset = api.register(fixture.id, singleColumn(values));
    const {observations, provenance, result: {metrics}} = await api.run(dataset, 'summary');
    assert.equal(observations.included, values.length);
    assert.deepEqual(provenance.selection, {start: 0, end: values.length});
    assert.deepEqual(Object.keys(metrics).sort(), [...summaryFields].sort());
    for (const field of summaryFields) {
      const expected = fixture.expected.metrics[field];
      assert.ok(Object.hasOwn(fixture.expected.metrics, field), 'Missing R expectation for ' + field);
      harness.compare('summary', field, metrics[field].value, expected, fixture.id + ' ' + field);
      if (expected === null) assert.ok(metrics[field].reason, fixture.id + ' must explain the missing result');
    }

    const positions = fixture.options?.percentiles ?? referenceProbabilities;
    const {result: {quantiles}} = await api.run(dataset, 'quantiles', {probabilities: positions});
    assert.equal(quantiles.length, positions.length, fixture.id);
    for (const [i, quantile] of quantiles.entries()) {
      harness.compare('quantiles', 'probability', quantile.p, positions[i], fixture.id);
      harness.compare('quantiles', 'estimate', quantile.value, values.length ? fixture.expected.quantiles[i] : null, fixture.id);
      if (!values.length) assert.equal(quantile.reason, 'NO_ELIGIBLE_OBSERVATIONS', fixture.id);
    }

    const {result: {histogram}} = await api.run(dataset, 'histogram', {bins: fixture.options?.bins});
    assert.equal(histogram.bins.length, fixture.expected.histogram.length, fixture.id);
    for (const [i, bin] of histogram.bins.entries()) {
      const expected = fixture.expected.histogram[i];
      harness.compare('histogram', 'boundary', bin.lower, expected.lower, fixture.id + ' lower edge');
      harness.compare('histogram', 'boundary', bin.upper, expected.upper, fixture.id + ' upper edge');
      harness.compare('histogram', 'count', bin.count, expected.count, fixture.id + ' bin count');
    }
    harness.compare('histogram', 'count', histogram.bins.reduce((sum, bin) => sum + bin.count, 0),
      values.length, fixture.id + ' total bin count');
    if (!values.length) assert.equal(histogram.reason, 'NO_ELIGIBLE_OBSERVATIONS', fixture.id);

    const {result: {empirical}} = await api.run(dataset, 'empirical-distribution');
    compareEmpirical(harness, empirical, values, fixture.id);
  }
  t.diagnostic(JSON.stringify({reference: 'Base R ' + references.version + ' and direct empirical counts',
    comparisons: harness.report()}));
});

test('worker paired alignment matches complete-case selection and preserves source order', async t => {
  const [{createReferenceHarness}, api] = await Promise.all([referenceTools, referenceWorker()]);
  const harness = createReferenceHarness();
  for (const fixture of references.pairs) {
    const dataset = api.register(fixture.id, fixture.rows, ['X','Y']);
    const expected = fixture.rows.flatMap((values, row) => values.every(Number.isFinite) ? [{row, values}] : []);
    const {result: {alignment}, observations} = await api.run(dataset, 'paired-alignment');
    harness.compare('paired-alignment', 'sourceIndices', alignment.sourceIndices,
      Uint32Array.from(expected, item => item.row), fixture.id);
    harness.compare('paired-alignment', 'x', alignment.x, Float64Array.from(expected, item => item.values[0]), fixture.id);
    harness.compare('paired-alignment', 'y', alignment.y, Float64Array.from(expected, item => item.values[1]), fixture.id);
    harness.compare('paired-alignment', 'exclusions', observations.excluded, {
      missing: fixture.expected.excluded, invalid: 0, censored: 0, unresolved: 0, compatibleText: 0,
    }, fixture.id);
    assert.equal(observations.included, fixture.expected.n);
  }
  t.diagnostic(JSON.stringify({reference: 'Base R complete-case counts and direct source positions',
    comparisons: harness.report()}));
});

test('worker reports binary64 edge outcomes and counts exact boundary ties', async () => {
  const [{createReferenceHarness}, api] = await Promise.all([referenceTools, referenceWorker()]);
  const harness = createReferenceHarness();
  const largest = Number.MAX_VALUE;
  const extremes = api.register('Opposite finite extremes', [[-largest],[largest]]);
  const {result: {metrics}} = await api.run(extremes, 'summary');
  assert.deepEqual(metrics.sum, {value: 0});
  assert.deepEqual(metrics.mean, {value: 0});
  assert.deepEqual(metrics.populationStdDev, {value: largest});
  assert.deepEqual(metrics.populationVariance, {value: null, reason: 'OVERFLOW'});
  assert.deepEqual(metrics.sampleVariance, {value: null, reason: 'OVERFLOW'});
  const {result: {quantiles}} = await api.run(extremes, 'quantiles', {probabilities: [0,.5,1]});
  harness.compare('quantiles', 'endpoint', quantiles[0].value, -largest, 'lower endpoint');
  harness.compare('quantiles', 'estimate', quantiles[1].value, 0, 'opposite-sign interpolation');
  harness.compare('quantiles', 'endpoint', quantiles[2].value, largest, 'upper endpoint');

  const adjacent = api.register('Adjacent binary64 values', [[1],[1+Number.EPSILON]]);
  const collapsed = await api.run(adjacent, 'histogram', {bins:80});
  assert.deepEqual(collapsed.result.histogram.bins, [{lower:1,upper:1+Number.EPSILON,count:2}]);
  const tiedValues = Float64Array.of(-0, 0, 1, 1, 2);
  const tied = api.register('Tied boundaries', singleColumn(tiedValues));
  const bins = await api.run(tied, 'histogram', {bins:2});
  assert.deepEqual(bins.result.histogram.bins.map(({count}) => count), [2,3]);
  const {result: {empirical}} = await api.run(tied, 'empirical-distribution');
  compareEmpirical(harness, empirical, tiedValues, 'signed zeros and ties');

  const tiny = api.register('Subnormal observations', [[Number.MIN_VALUE],[2*Number.MIN_VALUE]]);
  const tinySummary = await api.run(tiny, 'summary');
  assert.deepEqual(tinySummary.result.metrics.sampleVariance, {value:null,reason:'UNDERFLOW'});
  const singleton = api.register('Singleton', [[5]]);
  const one = await api.run(singleton, 'summary');
  assert.deepEqual(one.result.metrics.sampleVariance, {value:null,reason:'INSUFFICIENT_OBSERVATIONS'});
  const none = await api.run(singleton, 'summary', undefined, {start:1,end:1});
  assert.deepEqual(none.result.metrics.mean, {value:null,reason:'NO_OBSERVATIONS'});
});

test('seeded inputs preserve permutation, scale and translation relations across worker methods', async () => {
  const [{createReferenceHarness, fixtureData}, api] = await Promise.all([referenceTools, referenceWorker()]);
  const harness = createReferenceHarness();
  const values = fixtureData({generator:{count:37,seed:405,modulo:29}});
  const scale = 4;
  const shift = -32;
  const original = api.register('Original', singleColumn(values));
  const transformedValues = values.toReversed().map(value => value * scale + shift);
  const transformed = api.register('Reversed, scaled and shifted', singleColumn(transformedValues));
  const [before, after] = await Promise.all([api.run(original,'summary'),api.run(transformed,'summary')]);
  harness.compare('summary','mean',after.result.metrics.mean.value,before.result.metrics.mean.value*scale+shift,'affine mean');
  harness.compare('summary','sampleVariance',after.result.metrics.sampleVariance.value,
    before.result.metrics.sampleVariance.value*scale**2,'scaled sample variance');
  const [first, second] = await Promise.all([api.run(original,'quantiles'),api.run(transformed,'quantiles')]);
  for (const [i, quantile] of first.result.quantiles.entries()) {
    harness.compare('quantiles','estimate',second.result.quantiles[i].value,quantile.value*scale+shift,'affine quantile');
  }
  const [beforeBins,afterBins]=await Promise.all([
    api.run(original,'histogram',{bins:4}),api.run(transformed,'histogram',{bins:4}),
  ]);
  for (const [i, bin] of beforeBins.result.histogram.bins.entries()) {
    const afterBin=afterBins.result.histogram.bins[i];
    harness.compare('histogram','count',afterBin.count,bin.count,'affine bin membership');
    harness.compare('histogram','boundary',afterBin.lower,bin.lower*scale+shift,'affine lower edge');
    harness.compare('histogram','boundary',afterBin.upper,bin.upper*scale+shift,'affine upper edge');
  }
  const distribution = await api.run(transformed,'empirical-distribution');
  compareEmpirical(harness,distribution.result.empirical,transformedValues,'transformed empirical counts');
});

test('swapping paired axes preserves the same pinned source positions and exclusions', async () => {
  const [{createReferenceHarness}, api] = await Promise.all([referenceTools, referenceWorker()]);
  const harness = createReferenceHarness();
  const rows = [[-0,4],[null,5],[8,null],[-3,0],[6,-0]];
  const original = api.register('Original axes',rows,['X','Y']);
  const swapped = api.register('Swapped axes',rows.map(([x,y]) => [y,x]),['Y','X']);
  const selection = {start:0,end:4};
  const [before,after] = await Promise.all([
    api.run(original,'paired-alignment',undefined,selection),
    api.run(swapped,'paired-alignment',undefined,selection),
  ]);
  const a = before.result.alignment;
  const b = after.result.alignment;
  harness.compare('paired-alignment','sourceIndices',a.sourceIndices,Uint32Array.of(0,3),'reference source positions');
  harness.compare('paired-alignment','sourceIndices',b.sourceIndices,a.sourceIndices,'swapped source positions');
  harness.compare('paired-alignment','x',b.x,a.y,'swapped X values');
  harness.compare('paired-alignment','y',b.y,a.x,'swapped Y values');
  harness.compare('paired-alignment','exclusions',after.observations.excluded,before.observations.excluded,'swapped exclusions');
  assert.ok(Object.is(b.y[0],-0));
});
