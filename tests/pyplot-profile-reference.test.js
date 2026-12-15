const assert = require('node:assert/strict');
const {test} = require('node:test');
const references = require('./fixtures/pyplot-reference/phase17-r.json');

const numeric = () => import('../pyplot/core/profile-numeric.mjs');
const paired = () => import('../pyplot/core/profile-paired.mjs');
const exactMetrics = new Set(['count', 'zeroCount', 'positiveCount', 'negativeCount', 'min', 'max']);
const dimensionlessMetrics = new Set([
  'populationSkewness', 'sampleSkewness', 'populationExcessKurtosis',
  'sampleExcessKurtosis', 'coefficientOfVariation', 'pearson', 'spearman'
]);
const referenceTolerance = {relative: 2e-12, dimensionlessAbsolute: 2e-13, physicalAbsolute: 8 * Number.MIN_VALUE};
const computation = import('../pyplot/core/statistical-computation.mjs');
const datasets = import('../pyplot/core/dataset.mjs');

function fixtureData(fixture) {
  if (!fixture.generator) return Float64Array.from(fixture.values);
  const {count, seed, modulo} = fixture.generator;
  let state = seed;
  return Float64Array.from({length: count}, () => {
    state = (state * 48271) % 2147483647;
    return state % modulo;
  });
}

function diagnostics() {
  let comparisons = 0;
  let maxAbsoluteError = 0;
  let maxRelativeError = 0;
  let maxToleranceRatio = 0;
  return {
    exact(actual, expected, label) {
      comparisons++;
      assert.equal(actual, expected, label);
    },
    compare(actual, expected, label, metric) {
      comparisons++;
      assert.ok(Number.isFinite(actual), label + ' should be finite');
      const absolute = dimensionlessMetrics.has(metric) ?
        referenceTolerance.dimensionlessAbsolute : referenceTolerance.physicalAbsolute;
      const error = Math.abs(actual - expected);
      const allowed = absolute + referenceTolerance.relative * Math.abs(expected);
      maxAbsoluteError = Math.max(error, maxAbsoluteError);
      if (expected !== 0) maxRelativeError = Math.max(error / Math.abs(expected), maxRelativeError);
      maxToleranceRatio = Math.max(error / allowed, maxToleranceRatio);
      assert.ok(error <= allowed, label + ': actual ' + actual + ', reference ' + expected + ', deviation ' + error);
    },
    report() {
      return {comparisons, maxAbsoluteError, maxRelativeError, maxToleranceRatio, tolerance: referenceTolerance};
    }
  };
}

function compareMetric(check, result, expected, key, dataset) {
  const label = dataset + ' ' + key;
  assert.ok(result && Object.hasOwn(result, 'value'), label + ' does not have a scalar result');
  if (expected === null) {
    check.exact(result.value, null, label);
    assert.ok(result.reason, label + ' must explain its unavailable result');
  } else if (exactMetrics.has(key)) {
    check.exact(result.value, expected, label);
  } else {
    check.compare(result.value, expected, label, key);
  }
}

test('independent base R references cover univariate metrics, Type 7 quantiles, bins and whiskers', async t => {
  const {numericProfile} = await numeric();
  const check = diagnostics();
  for (const fixture of references.numeric) {
    const values = fixtureData(fixture);
    const actual = await numericProfile(values, fixture.options ?? {});
    for (const [name, expected] of Object.entries(fixture.expected.metrics)) {
      compareMetric(check, actual.metrics[name], expected, name, fixture.id);
    }
    check.exact(actual.quantiles.length, fixture.expected.quantiles.length, fixture.id + ' quantile count');
    actual.quantiles.forEach(({value}, index) =>
      check.compare(value, fixture.expected.quantiles[index], fixture.id + ' quantile ' + index));
    if (fixture.expected.box) {
      for (const [key, expected] of Object.entries(fixture.expected.box)) {
        if (key === 'below' || key === 'above') check.exact(actual.box[key], expected, fixture.id + ' ' + key);
        else check.compare(actual.box[key], expected, fixture.id + ' ' + key);
      }
    }
    if (!values.length) check.exact(actual.duplicates, null, fixture.id + ' duplicate evidence');
    else for (const [key, expected] of Object.entries(fixture.expected.duplicates)) {
      check.exact(actual.duplicates[key], expected, fixture.id + ' duplicate ' + key);
    }
    const bins = actual.histogram?.bins ?? [];
    check.exact(bins.length, fixture.expected.histogram.length, fixture.id + ' histogram bins');
    check.exact(bins.reduce((n, bin) => n + bin.count, 0), values.length, fixture.id + ' histogram total');
    bins.forEach((bin, index) => {
      const expected = fixture.expected.histogram[index];
      check.exact(bin.count, expected.count, fixture.id + ' histogram count ' + index);
      check.compare(bin.lower, expected.lower, fixture.id + ' histogram lower ' + index);
      check.compare(bin.upper, expected.upper, fixture.id + ' histogram upper ' + index);
    });
  }
  t.diagnostic(JSON.stringify({reference: 'R ' + references.version, datasets: references.numeric.length, ...check.report()}));
});

function computationRequest(dataset, method, options) {
  return {
    schemaVersion: 1,
    method,
    methodVersion: 1,
    source: {
      datasetId: dataset.id,
      version: dataset.version,
      datasetSchemaVersion: dataset.schemaVersion,
      columnId: dataset.columns[0].id,
    },
    options,
  };
}

test('versioned summary and histogram results preserve the independent R reference outcomes', async t => {
  const [{createStatisticalComputation, STATISTICAL_METHODS}, {DatasetRegistry}] =
    await Promise.all([computation, datasets]);
  const registry = new DatasetRegistry();
  const compute = createStatisticalComputation(registry);
  const check = diagnostics();
  for (const fixture of references.numeric) {
    const values = fixtureData(fixture);
    const dataset = registry.register({
      name: fixture.id, source: {kind: 'sample'}, columns: [{name: 'Measurement', type: 'number'}],
      rows: Array.from(values, value => [value]),
    });
    const summary = await compute(computationRequest(dataset, 'summary'));
    assert.equal(summary.schemaVersion, 1);
    assert.equal(summary.observations.included, values.length);
    assert.equal(summary.request.source.version, dataset.version);
    assert.deepEqual(summary.provenance.selection, {start: 0, end: values.length});
    for (const key of STATISTICAL_METHODS.summary.metrics) {
      compareMetric(check, summary.result.metrics[key], fixture.expected.metrics[key], key, fixture.id);
    }
    const positions = fixture.options?.percentiles ?? [.01,.05,.10,.25,.50,.75,.90,.95,.99];
    const quantiles = await compute(computationRequest(dataset, 'quantiles', {probabilities: positions}));
    assert.deepEqual(quantiles.result.quantiles.map(({p}) => p), positions);
    if (values.length) {
      quantiles.result.quantiles.forEach(({value}, index) =>
        check.compare(value, fixture.expected.quantiles[index], fixture.id + ' versioned quantile ' + index));
    } else {
      assert.ok(quantiles.result.quantiles.every(({value,reason}) => value === null && reason === 'NO_ELIGIBLE_OBSERVATIONS'));
    }
    const distribution = await compute(computationRequest(dataset, 'empirical-distribution'));
    const {steps,exactAtReportedThresholds} = distribution.result.empirical;
    assert.equal(exactAtReportedThresholds,true);
    assert.ok(steps.length<=21);
    if (values.length) check.exact(steps.at(-1).count, values.length, fixture.id + ' terminal ECDF count');
    for (const {value,count,proportion} of steps) {
      const expectedCount=values.reduce((total, observation) => total + Number(observation <= value),0);
      check.exact(count,expectedCount,fixture.id + ' ECDF count at threshold');
      check.exact(proportion,expectedCount/values.length,fixture.id + ' ECDF fraction at threshold');
    }
    const histogram = await compute(computationRequest(dataset, 'histogram', {bins: fixture.options?.bins}));
    const {bins, reason} = histogram.result.histogram;
    check.exact(bins.length, fixture.expected.histogram.length, fixture.id + ' histogram bins');
    check.exact(bins.reduce((total, bin) => total + bin.count, 0), values.length, fixture.id + ' bin conservation');
    if (!values.length) assert.equal(reason, 'NO_ELIGIBLE_OBSERVATIONS');
    bins.forEach((bin, index) => {
      const expected = fixture.expected.histogram[index];
      check.exact(bin.count, expected.count, fixture.id + ' histogram count ' + index);
      check.compare(bin.lower, expected.lower, fixture.id + ' histogram lower ' + index);
      check.compare(bin.upper, expected.upper, fixture.id + ' histogram upper ' + index);
    });
  }
  t.diagnostic(JSON.stringify({reference: 'R ' + references.version, ...check.report()}));
});

test('statistical contracts normalize explicit defaults and reject unsupported versions and options', async () => {
  const {normalizeStatisticalRequest} = await computation;
  const request = computationRequest({id: 'dataset', version: 3, schemaVersion: 1, columns: [{id: 'number'}]}, 'histogram');
  const normalized = normalizeStatisticalRequest(request);
  assert.deepEqual(normalized.options, {bins: null});
  assert.equal(normalized.selection, null);
  assert.equal(normalized.eligibility, 'valid-stored-finite-numbers');
  assert.deepEqual(normalizeStatisticalRequest(normalized), normalized);
  const quartileRequest = {...request,method:'quantiles',options:{probabilities:[.75,.25,.25,.5]}};
  assert.deepEqual(normalizeStatisticalRequest(quartileRequest).options.probabilities,[.25,.5,.75]);
  for (const change of [
    {schemaVersion: 2}, {method: 'constructor'}, {methodVersion: 2}, {options: {bins: 81}},
    {options: {bins: 1.5}}, {options: {other: true}}, {eligibility: 'coerce-text'},
    {selection: {start: 2, end: 1}}, {source: {...request.source, version: 0}},
    {source: {...request.source, columnId: ''}}, {method: 'summary', options: {bins: 4}},
    {method: 'quantiles',options:{probabilities:[]}}, {method:'quantiles',options:{probabilities:[NaN]}},
    {method:'paired-alignment',source:{datasetId:'d',version:1,datasetSchemaVersion:1,xColumnId:'x',yColumnId:'x'}},
  ]) {
    assert.throws(() => normalizeStatisticalRequest({...request, ...change}), {code: 'INVALID_STATISTICAL_REQUEST'});
  }
});

test('statistical results conserve exclusion counts, use historical pins, and isolate results', async () => {
  const [{createStatisticalComputation}, {DatasetRegistry}] = await Promise.all([computation, datasets]);
  const registry = new DatasetRegistry();
  const dataset = registry.register({
    name: 'Eligibility', source: {kind: 'sample'},
    columns: [{name: 'Measurement', type: 'number', unit: 'mm', validationPolicy: {
      missingTokens: ['NA'], nonDetectTokens: ['ND'], detectionLimit: 0.02,
    }}],
    rows: [[1], [3], ['2'], ['<0.01'], ['ND'], ['NA'], [null], ['bad'], ['1,234'], [0]],
  });
  registry.revise(dataset.id, dataset.version, {name: 'Later revision'});
  const compute = createStatisticalComputation(registry);
  const request = {...computationRequest(dataset, 'summary'), selection: {start: 0, end: 9}};
  const result = await compute(request);
  assert.deepEqual(result.observations, {
    total: 9, included: 2, excluded: {missing: 2, invalid: 1, censored: 2, unresolved: 1, compatibleText: 1},
  });
  assert.equal(result.result.metrics.mean.value, 2);
  assert.equal(result.request.source.version, dataset.version);
  assert.equal(result.provenance.unit, 'mm');
  result.result.metrics.mean.value = 100;
  assert.equal((await compute(request)).result.metrics.mean.value, 2);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(compute(request, {signal: controller.signal}), {code: 'ABORTED'});
  await assert.rejects(compute({...request, selection: {start: 0, end: 11}}), {code: 'INVALID_PROFILE_REQUEST'});
  const label = registry.register({
    name: 'Labels', source: {kind: 'sample'}, columns: [{name: 'Label', type: 'text'}], rows: [['x']],
  });
  await assert.rejects(compute(computationRequest(label, 'summary')), {code: 'INVALID_STATISTICAL_MEASUREMENT'});
});

test('independent R covariance and rank references use complete rows and tied average ranks', async t => {
  const {pairStatistics} = await paired();
  const [{createStatisticalComputation}, {DatasetRegistry}] = await Promise.all([computation, datasets]);
  const registry = new DatasetRegistry();
  const compute = createStatisticalComputation(registry);
  const check = diagnostics();
  for (const fixture of references.pairs) {
    const rows = fixture.rows.filter(row => row.every(value => value !== null));
    check.exact(rows.length, fixture.expected.n, fixture.id + ' eligible pair count');
    check.exact(fixture.rows.length - rows.length, fixture.expected.excluded, fixture.id + ' excluded pair count');
    const dataset=registry.register({name:fixture.id,source:{kind:'sample'},
      columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],rows:fixture.rows});
    const request=computationRequest(dataset,'paired-alignment');
    const {columnId,...pin}=request.source;
    request.source={...pin,xColumnId:columnId,yColumnId:dataset.columns[1].id};
    const aligned=await compute(request);
    const {sourceIndices,x,y}=aligned.result.alignment;
    assert.deepEqual([...sourceIndices],fixture.rows.flatMap((row,index)=>row.every(value=>value!==null)?[index]:[]));
    assert.deepEqual([...x],rows.map(row=>row[0]));
    assert.deepEqual([...y],rows.map(row=>row[1]));
    check.exact(aligned.observations.included,fixture.expected.n,fixture.id + ' versioned pair count');
    check.exact(aligned.observations.excluded.missing,fixture.expected.excluded,fixture.id + ' versioned exclusion count');
    const actual = await pairStatistics(
      Float64Array.from(rows, row => row[0]), Float64Array.from(rows, row => row[1]), async () => {});
    for (const name of ['populationCovariance', 'sampleCovariance', 'pearson', 'spearman']) {
      compareMetric(check, actual[name], fixture.expected[name], name, fixture.id);
    }
  }
  t.diagnostic(JSON.stringify({reference: 'R ' + references.version, datasets: references.pairs.length, ...check.report()}));
});

test('paired alignment keeps source order and reconciles mixed exclusions on a historical revision', async () => {
  const [{createStatisticalComputation}, {DatasetRegistry}] = await Promise.all([computation, datasets]);
  const registry = new DatasetRegistry();
  const dataset = registry.register({
    name: 'Paired exclusion fixture', source: {kind: 'sample'},
    columns: [{name:'X',type:'number',unit:'mm'},{name:'Y',type:'number',unit:'g'}],
    rows: [[0,0],[null,20],[2,'<0.5'],['3',30],['bad',null],[4,40],[5,'1,234'],[7,'bad'],[6,60]],
  });
  registry.revise(dataset.id,dataset.version,{name:'Current revision'});
  const compute=createStatisticalComputation(registry);
  const request=computationRequest(dataset,'paired-alignment');
  const {columnId,...pin}=request.source;
  request.source={...pin,xColumnId:columnId,yColumnId:dataset.columns[1].id};
  request.selection={start:1,end:9};
  const result=await compute(request);
  assert.deepEqual(result.request.source,request.source);
  assert.deepEqual(result.provenance.units,{x:'mm',y:'g'});
  assert.deepEqual(result.observations,{
    total:8,included:2,excluded:{missing:2,invalid:1,censored:1,unresolved:1,compatibleText:1},
  });
  assert.deepEqual(result.result.alignment,{
    sourceIndices:Uint32Array.of(5,8),x:Float64Array.of(4,6),y:Float64Array.of(40,60),
  });
  const empty=await compute({...request,selection:{start:1,end:5}});
  assert.equal(empty.result.alignment.sourceIndices.length,0);
  assert.deepEqual(empty.warnings,['NO_ELIGIBLE_OBSERVATIONS']);
});

test('hand-derived exact binary64 cases distinguish scaled finite statistics and out-of-range metrics', async () => {
  const {numericProfile} = await numeric();
  const check = diagnostics();
  // The exact real-valued sum of a round-trippable power-of-two pair and 1 is 1.
  const power = 2 ** 1023;
  const cancellation = await numericProfile(Float64Array.of(power, 1, -power), {});
  compareMetric(check, cancellation.metrics.sum, 1, 'sum', 'opposite-magnitude cancellation');
  compareMetric(check, cancellation.metrics.mean, 1 / 3, 'mean', 'opposite-magnitude cancellation');
  compareMetric(check, cancellation.metrics.sampleVariance, null, 'sampleVariance', 'opposite-magnitude cancellation');
  assert.equal(cancellation.metrics.sampleVariance.reason, 'OVERFLOW');
  compareMetric(check, cancellation.metrics.sampleStdDev, power, 'sampleStdDev', 'opposite-magnitude cancellation');
  compareMetric(check, cancellation.metrics.medianAbsoluteDeviation, power, 'medianAbsoluteDeviation', 'opposite-magnitude cancellation');
  const sameSign = await numericProfile(Float64Array.of(power, power), {});
  compareMetric(check, sameSign.metrics.sum, null, 'sum', 'same-magnitude overflow');
  assert.equal(sameSign.metrics.sum.reason, 'OVERFLOW');
  compareMetric(check, sameSign.metrics.mean, power, 'mean', 'same-magnitude overflow');
  compareMetric(check, sameSign.metrics.sampleVariance, 0, 'sampleVariance', 'same-magnitude overflow');
  const small = 2 ** -701;
  const underflow = await numericProfile(Float64Array.of(-small, small), {});
  compareMetric(check, underflow.metrics.mean, 0, 'mean', 'opposite small observations');
  compareMetric(check, underflow.metrics.populationVariance, null, 'populationVariance', 'variance underflows');
  assert.equal(underflow.metrics.populationVariance.reason, 'UNDERFLOW');
  compareMetric(check, underflow.metrics.populationStdDev, small, 'populationStdDev', 'standard deviation is representable');
  // Stored identity distinguishes zero signs. Both are zeros in arithmetic.
  const zeros = await numericProfile(Float64Array.of(-0, -0, 0, 1, -1), {});
  assert.equal(zeros.metrics.zeroCount.value, 3);
  assert.deepEqual(zeros.duplicates, {distinct: 4, groups: 1, rows: 2, extra: 1});
  // For [1...5], the centered squared and fourth-power sums are 10 and 34.
  const analytical = await numericProfile(Float64Array.of(1, 2, 3, 4, 5), {ratioScale: true});
  compareMetric(check, analytical.metrics.sampleVariance, 10 / 4, 'sampleVariance', 'hand-derived sequence');
  compareMetric(check, analytical.metrics.populationVariance, 10 / 5, 'populationVariance', 'hand-derived sequence');
  compareMetric(check, analytical.metrics.populationExcessKurtosis, (34 / 5) / 4 - 3, 'populationExcessKurtosis', 'hand-derived sequence');
  // For seven observations, the inclusive quartiles are the means at positions
  // (2, 3) and (5, 6). The upper fence is 9, so 75 is flagged and 5 is the whisker.
  const outlier = await numericProfile(Float64Array.of(0, 1, 2, 3, 4, 5, 75), {});
  assert.deepEqual(outlier.box, {q1: 1.5, median: 3, q3: 4.5, lowerFence: -3, upperFence: 9,
    lowerWhisker: 0, upperWhisker: 5, below: 0, above: 1});
  const exactBins = await numericProfile(Float64Array.of(0, 1, 2, 3, 4), {bins: 4});
  assert.deepEqual(exactBins.histogram.bins.map(bin => bin.count), [1, 1, 1, 2]);
  const {pairStatistics} = await paired();
  // y = 2x + 6 gives a paired cross-product sum twice the centered squared sum.
  const linear = await pairStatistics(Float64Array.of(1, 2, 3, 4, 5),
    Float64Array.of(8, 10, 12, 14, 16), async () => {});
  compareMetric(check, linear.sampleCovariance, 20 / 4, 'sampleCovariance', 'hand-derived pair');
  compareMetric(check, linear.populationCovariance, 20 / 5, 'populationCovariance', 'hand-derived pair');
  compareMetric(check, linear.pearson, 1, 'pearson', 'hand-derived pair');
  compareMetric(check, linear.spearman, 1, 'spearman', 'hand-derived pair');
  const reciprocal = await pairStatistics(Float64Array.of(-(2 ** 700), 2 ** 700),
    Float64Array.of(-(2 ** -700), 2 ** -700), async () => {});
  compareMetric(check, reciprocal.sampleCovariance, 2, 'sampleCovariance', 'reciprocal power pair');
  compareMetric(check, reciprocal.pearson, 1, 'pearson', 'reciprocal power pair');
});

test('seeded transformations preserve variance, quantile order, and eligible histogram totals', async () => {
  const {numericProfile} = await numeric();
  const check = diagnostics();
  const values = fixtureData({generator: {count: 501, seed: 4625, modulo: 1009}});
  const transformed = Float64Array.from(values, value => 2 ** 22 + 8 * value);
  const base = await numericProfile(values, {});
  const moved = await numericProfile(transformed, {});
  const reversed = await numericProfile(values.slice().reverse(), {});
  check.compare(moved.metrics.sampleVariance.value, base.metrics.sampleVariance.value * 64, 'scaled sample variance');
  check.compare(moved.metrics.sampleStdDev.value, base.metrics.sampleStdDev.value * 8, 'scaled sample standard deviation');
  check.compare(moved.metrics.mean.value, base.metrics.mean.value * 8 + 2 ** 22, 'translated and scaled mean');
  check.compare(moved.metrics.median.value, base.metrics.median.value * 8 + 2 ** 22, 'translated and scaled median');
  check.compare(reversed.metrics.populationVariance.value, base.metrics.populationVariance.value, 'permuted variance');
  assert.ok(base.metrics.populationVariance.value >= 0);
  for (let index = 1; index < base.quantiles.length; index++) {
    assert.ok(base.quantiles[index - 1].value <= base.quantiles[index].value);
  }
  assert.equal(moved.histogram.bins.reduce((count, bin) => count + bin.count, 0), values.length);
});
