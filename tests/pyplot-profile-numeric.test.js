const test = require('node:test');
const assert = require('node:assert/strict');

const implementation = import('../pyplot/core/profile-numeric.mjs');
const profile = async (values, options, checkpoint) =>
  (await implementation).numericProfile(Float64Array.from(values), options, checkpoint);
const close = (actual, expected, tolerance = 1e-12) => {
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    'Expected ' + actual + ' to agree with ' + expected);
};

test('descriptive statistics follow independently derived arithmetic, moment and quantile conventions', async () => {
  const result = await profile([1, 2, 3, 4, 5], {ratioScale: true, percentiles: [0, .25, .5, .75, 1], bins: 2});
  const expected = {
    count: 5, sum: 15, sumOfSquares: 55, min: 1, max: 5, range: 4,
    mean: 3, median: 3, populationVariance: 2, sampleVariance: 2.5,
    populationStdDev: Math.sqrt(2), sampleStdDev: Math.sqrt(2.5), standardError: Math.sqrt(.5),
    meanAbsoluteDeviation: 1.2, medianAbsoluteDeviation: 1, geometricMean: 120 ** .2,
    harmonicMean: 300 / 137, iqr: 2, coefficientOfVariation: Math.sqrt(2.5) / 3 * 100,
    populationSkewness: 0, sampleSkewness: 0, populationExcessKurtosis: -1.3,
    sampleExcessKurtosis: -1.2, positiveCount: 5, zeroCount: 0, negativeCount: 0
  };
  for (const [name, value] of Object.entries(expected)) close(result.metrics[name].value, value);
  assert.deepEqual(result.quantiles.map(x => x.value), [1, 2, 3, 4, 5]);
  assert.deepEqual(result.histogram, {
    method: 'fixed-count', bins: [{lower: 1, upper: 3, count: 2}, {lower: 3, upper: 5, count: 3}]
  });
  assert.equal(result.empirical.at(-1).proportion, 1);
  assert.deepEqual(result.modes, {values: [], count: 0, truncated: false});
});

test('small, constant, empty and nonpositive samples receive defined statuses', async () => {
  const empty = await profile([]);
  assert.equal(empty.metrics.count.value, 0);
  assert.deepEqual(empty.metrics.mean, {value: null, reason: 'NO_OBSERVATIONS'});
  assert.equal(empty.histogram, null);
  const single = await profile([10], {ratioScale: true});
  assert.equal(single.metrics.populationVariance.value, 0);
  assert.equal(single.metrics.geometricMean.value, 10);
  assert.equal(single.metrics.sampleVariance.reason, 'INSUFFICIENT_OBSERVATIONS');
  assert.equal(single.metrics.populationSkewness.reason, 'CONSTANT_OBSERVATIONS');
  assert.deepEqual(single.histogram.bins, [{lower: 10, upper: 10, count: 1}]);
  const constant = await profile([2, 2, 2, 2]);
  assert.equal(constant.constant, true);
  assert.equal(constant.metrics.sampleExcessKurtosis.reason, 'CONSTANT_OBSERVATIONS');
  assert.equal(constant.metrics.coefficientOfVariation.reason, 'RATIO_SCALE_REQUIRED');
  const signs = await profile([-1, 0, 1], {ratioScale: true});
  assert.equal(signs.metrics.geometricMean.reason, 'NONPOSITIVE_OBSERVATION');
  assert.equal(signs.metrics.harmonicMean.reason, 'NONPOSITIVE_OBSERVATION');
  assert.equal(signs.metrics.coefficientOfVariation.reason, 'ZERO_MEAN');
  assert.equal(signs.metrics.negativeCount.value, 1);
  assert.equal(signs.metrics.zeroCount.value, 1);
});

test('compensation, exact binary fallback and shifted deviations retain resolvable precision', async () => {
  const cancelled = await profile([1e16, 1, -1e16]);
  assert.equal(cancelled.metrics.sum.value, 1);
  assert.equal(cancelled.metrics.mean.value, 1 / 3);
  const subnormal = await profile([Number.MAX_VALUE, Number.MIN_VALUE, -Number.MAX_VALUE], {ratioScale: true});
  assert.equal(subnormal.metrics.sum.value, Number.MIN_VALUE);
  assert.equal(subnormal.metrics.mean.reason, 'UNDERFLOW');
  assert.equal(subnormal.metrics.coefficientOfVariation.reason, 'OVERFLOW');
  const tinyScale = await profile([Number.MIN_VALUE, 0, 0], {ratioScale: true});
  assert.equal(tinyScale.metrics.mean.reason, 'UNDERFLOW');
  close(tinyScale.metrics.coefficientOfVariation.value, 100 * Math.sqrt(3));
  const mixedScale = await profile([1e308, -1e308, 1e-20], {ratioScale: true});
  assert.ok(mixedScale.metrics.mean.value > 0);
  assert.equal(mixedScale.metrics.coefficientOfVariation.reason, 'OVERFLOW');
  const recovered = await profile([1, 1e-200, 1e-300, -1, -1e-200]);
  assert.equal(recovered.metrics.sum.value, 1e-300);
  const nearby = await profile([1e16, 1e16 + 2]);
  assert.equal(nearby.metrics.populationVariance.value, 1);
  close(nearby.metrics.sampleVariance.value, 2);
  assert.equal(nearby.nearConstant, true);
  const extreme = await profile([-Number.MAX_VALUE, Number.MAX_VALUE], {bins: 4});
  assert.equal(extreme.metrics.range.reason, 'OVERFLOW');
  assert.equal(extreme.metrics.populationVariance.reason, 'OVERFLOW');
  assert.equal(extreme.metrics.populationStdDev.value, Number.MAX_VALUE);
  assert.equal(extreme.metrics.sampleStdDev.reason, 'OVERFLOW');
  assert.equal(extreme.metrics.median.value, 0);
  assert.equal(extreme.metrics.medianAbsoluteDeviation.value, Number.MAX_VALUE);
  assert.ok(extreme.histogram.bins.every(x => Number.isFinite(x.lower) && Number.isFinite(x.upper)));
  const uniform = await profile([Number.MAX_VALUE, Number.MAX_VALUE]);
  assert.equal(uniform.metrics.mean.value, Number.MAX_VALUE);
  assert.equal(uniform.metrics.sum.reason, 'OVERFLOW');
});

test('robust diagnostics preserve duplicate identity and reconcile bounded visual summaries', async () => {
  const result = await profile([100, 4, 3, 2, 2, 1], {bins: 6});
  assert.deepEqual(result.box, {
    q1: 2, median: 2.5, q3: 3.75, lowerFence: -.625, upperFence: 6.375,
    lowerWhisker: 1, upperWhisker: 4, below: 0, above: 1
  });
  assert.deepEqual(result.duplicates, {distinct: 5, groups: 1, rows: 2, extra: 1});
  assert.deepEqual(result.modes, {values: [2], count: 2, truncated: false});
  assert.equal(result.histogram.bins.reduce((sum, bin) => sum + bin.count, 0), 6);
  const signs = await profile([-0, 0, -0, 0]);
  assert.deepEqual(signs.duplicates, {distinct: 2, groups: 2, rows: 4, extra: 2});
  assert.deepEqual(signs.modes.values, [-0, 0]);
  assert.deepEqual(signs.empirical, [{value: 0, count: 4, proportion: 1}]);
  const bounded = await profile(Array.from({length: 60}, (_, index) => Math.floor(index / 2)));
  assert.ok(bounded.empirical.length <= 21);
  assert.equal(bounded.modes.values.length, 20);
  assert.equal(bounded.modes.truncated, true);
});

test('translation, scaling, permutation and frequency invariants hold on a deterministic sample', async () => {
  let state = 1001;
  const data = Array.from({length: 5000}, () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return (state % 1000) - 500;
  });
  const orig = await profile(data);
  const reverse = await profile(data.slice().reverse());
  const translated = await profile(data.map(value => value + 100000));
  const scaled = await profile(data.map(value => 3 * value));
  close(orig.metrics.mean.value, reverse.metrics.mean.value);
  close(orig.metrics.sampleVariance.value, reverse.metrics.sampleVariance.value);
  close(orig.metrics.sampleVariance.value, translated.metrics.sampleVariance.value);
  close(orig.metrics.sampleVariance.value * 9, scaled.metrics.sampleVariance.value);
  close(orig.metrics.iqr.value * 3, scaled.metrics.iqr.value);
  assert.ok(orig.quantiles.every((item, index) => !index || item.value >= orig.quantiles[index - 1].value));
  assert.equal(orig.histogram.bins.reduce((sum, bin) => sum + bin.count, 0), data.length);
});

test('summary mode avoids sorting and full profiling exposes cooperative checkpoints', async () => {
  const values = [10, 1, 5, 4];
  const summary = await profile(values, {detail: 'summary'}, phase => {
    assert.notEqual(phase, 'sort');
  });
  assert.equal(summary.metrics.median.reason, 'NOT_REQUESTED');
  assert.equal(summary.histogram, null);
  assert.equal(summary.metrics.mean.value, 5);
  await assert.rejects(profile(values, {}, phase => {
    if (phase === 'sort') throw Error('cancelled');
  }), /cancelled/);
});
