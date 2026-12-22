// Exact empirical summaries of a transient buffer of eligible binary64 values.
import {binaryInteger,roundedBinaryRatio} from './profile-binary.mjs';

const SLICE = 2048;
const MODE_LIMIT = 20;
const DEFAULT_PERCENTILES = Object.freeze([.01, .05, .10, .25, .50, .75, .90, .95, .99]);
const DEFAULT_CHECKPOINT = () => {};
const absent = reason => ({value: null, reason});
const scalar = (value, nonzero = false) =>
  !Number.isFinite(value) ? absent('OVERFLOW') :
  value === 0 && nonzero ? absent('UNDERFLOW') : {value};

function scaled(value, scale) {
  return scalar(value * scale, value !== 0);
}

function squared(value, scale) {
  const root = value * scale;
  return scalar(root * root, value !== 0);
}

function exponentScale(value) {
  return value === 0 ? 1 : 2 ** Math.min(1023, Math.floor(Math.log2(value)));
}

// Neumaier compensation retains small terms lost in the primary sum.
function accumulator() {
  let sum = 0;
  let correction = 0;
  return {
    add(value) {
      const next = sum + value;
      correction += Math.abs(sum) >= Math.abs(value) ? (sum - next) + value : (value - next) + sum;
      sum = next;
    },
    result: () => sum + correction
  };
}

// Rare fallback for near-complete cancellation or terms subnormal after
// scaling. Each bit pattern is an integer multiple of 2^-1074.
async function exactTotals(values, scale, checkpoint) {
  const bits = new DataView(new ArrayBuffer(8));
  let total = 0n;
  for (let index = 0; index < values.length; index++) {
    total += binaryInteger(values[index], bits);
    if (index % SLICE === SLICE - 1) await checkpoint('scan');
  }
  const rounded = divisor => {
    const result = roundedBinaryRatio(total, divisor, -1074);
    return result.reason ? absent(result.reason.slice('NUMERIC_'.length)) : result;
  };
  const count = BigInt(values.length);
  return {sum: rounded(1n), mean: rounded(count),
    normalizedMean: roundedBinaryRatio(total, count, -1074 - Math.log2(scale))};
}

function blend(a, b, fraction) {
  if (fraction === 0 || a === b) return a;
  if (fraction === 1) return b;
  return a < 0 && b > 0 ? a * (1 - fraction) + b * fraction : a + (b - a) * fraction;
}

export function percentile(sorted, probability) {
  const index = (sorted.length - 1) * probability;
  const lower = Math.floor(index);
  return lower === sorted.length - 1 ? sorted[lower] :
    blend(sorted[lower], sorted[lower + 1], index - lower);
}

// Half the mean squared difference between successive eligible observations.
export async function successiveDifferenceVariance(values, checkpoint = DEFAULT_CHECKPOINT) {
  if (values.length < 2) return absent('INSUFFICIENT_OBSERVATIONS');
  let largest = 0;
  for (let index = 0; index < values.length; index++) {
    largest = Math.max(largest, Math.abs(values[index]));
    if (index % SLICE === SLICE - 1) await checkpoint('scan');
  }
  const scale = exponentScale(largest), total = accumulator();
  for (let index = 1; index < values.length; index++) {
    const difference = values[index] / scale - values[index - 1] / scale;
    total.add(difference * difference);
    if (index % SLICE === SLICE - 1) await checkpoint('scan');
  }
  return squared(Math.sqrt(total.result() / (2 * (values.length - 1))), scale);
}

export async function numericHistogram(values, bins, checkpoint) {
  if (!values.length) return {histogram: null, nearConstant: false};
  await checkpoint('sort');
  values.sort();
  await checkpoint('sort');
  const min = values[0], max = values[values.length - 1];
  const scale = exponentScale(Math.max(Math.abs(min), Math.abs(max)));
  return {
    histogram: await histogramOf(values, bins, checkpoint),
    nearConstant: min !== max && max / scale - min / scale <= 32 * Number.EPSILON,
  };
}

async function histogramOf(sorted, requested, checkpoint) {
  const min = sorted[0], max = sorted[sorted.length - 1];
  if (min === max) return {method: 'constant', bins: [{lower: min, upper: max, count: sorted.length}]};
  const bins = await histogramCounts(sorted,histogramEdges(min,max,sorted.length,requested),checkpoint);
  return {method: requested === null ? 'sturges' : 'fixed-count', bins};
}

export function histogramEdges(min,max,size,requested){
  if(min===max)return [min,max];
  const count = requested ?? Math.ceil(1 + Math.log2(size));
  const edges = [min];
  for (let bin = 1; bin <= count; bin++) {
    const edge = blend(min, max, bin / count);
    // Adjacent binary64 values may have fewer than the requested real edges.
    if (edge > edges.at(-1)) edges.push(edge);
  }
  return edges;
}

export async function histogramCounts(sorted,edges,checkpoint){
  const bins = edges.slice(1).map((upper, index) => ({lower: edges[index], upper, count: 0}));
  let bin = 0;
  for (let index = 0; index < sorted.length; index++) {
    while (bin < bins.length - 1 && sorted[index] >= bins[bin].upper) bin++;
    bins[bin].count++;
    if (index % SLICE === SLICE - 1) await checkpoint('distribution');
  }
  return bins;
}

async function distribution(sorted, requested, positions, checkpoint, includeHistogram) {
  const n = sorted.length;
  const q1 = percentile(sorted, .25), median = percentile(sorted, .50), q3 = percentile(sorted, .75);
  const scale = exponentScale(Math.max(Math.abs(q1), Math.abs(q3)));
  const iqr = q3 / scale - q1 / scale;
  const lower = (q1 / scale - 1.5 * iqr) * scale;
  const upper = (q3 / scale + 1.5 * iqr) * scale;
  const box = {q1, median, q3, lowerFence: Number.isFinite(lower) ? lower : null,
    upperFence: Number.isFinite(upper) ? upper : null, lowerWhisker: null, upperWhisker: null, below: 0, above: 0};
  if (!Number.isFinite(lower)) box.lowerFenceReason = 'OVERFLOW';
  if (!Number.isFinite(upper)) box.upperFenceReason = 'OVERFLOW';
  const duplicates = {distinct: 0, groups: 0, rows: 0, extra: 0};
  const modes = {values: [], count: 0, truncated: false};
  const empirical = [];
  const deviations = new Float64Array(n);
  let start = 0;
  let nextEmpirical = 0;
  for (let index = 0; index < n; index++) {
    const value = sorted[index];
    deviations[index] = Math.abs(value - median);
    if (value < lower) box.below++;
    else if (value > upper) box.above++;
    else {
      if (box.lowerWhisker === null) box.lowerWhisker = value;
      box.upperWhisker = value;
    }
    if (index === n - 1 || !Object.is(value, sorted[index + 1])) {
      const frequency = index - start + 1;
      duplicates.distinct++;
      if (frequency > 1) {
        duplicates.groups++;
        duplicates.rows += frequency;
        duplicates.extra += frequency - 1;
        if (frequency > modes.count) {
          modes.count = frequency;
          modes.values = [];
          modes.truncated = false;
        }
        if (frequency === modes.count) {
          if (modes.values.length < MODE_LIMIT) modes.values.push(value);
          else modes.truncated = true;
        }
      }
      // Signed zeros are distinguishable stored values for repetition, but the
      // empirical numeric order includes both at the same cumulative step.
      if (index >= nextEmpirical && !(value === 0 && sorted[index + 1] === 0)) {
        empirical.push({value, count: index + 1, proportion: (index + 1) / n});
        nextEmpirical = index + Math.ceil(n / 20);
      }
      start = index + 1;
    }
    if (index % SLICE === SLICE - 1) await checkpoint('distribution');
  }
  if (empirical.at(-1).count !== n) empirical.push({value: sorted[n - 1], count: n, proportion: 1});
  await checkpoint('sort');
  deviations.sort();
  await checkpoint('sort');
  let mad = scalar(percentile(deviations, .5));
  if (mad.reason === 'OVERFLOW') {
    const devScale = exponentScale(Math.max(Math.abs(sorted[0]), Math.abs(sorted[n - 1])));
    for (let index = 0; index < n; index++) {
      deviations[index] = Math.abs(sorted[index] / devScale - median / devScale);
      if (index % SLICE === SLICE - 1) await checkpoint('distribution');
    }
    deviations.sort();
    await checkpoint('sort');
    mad = scaled(percentile(deviations, .5), devScale);
  }
  return {box, duplicates, modes, empirical, histogram: includeHistogram?await histogramOf(sorted, requested, checkpoint):null,
    quantiles: positions.map(p => ({p, value: percentile(sorted, p)})),
    medians: {median: scalar(median), iqr: scalar(q3 - q1), medianAbsoluteDeviation: mad}};
}

const STATISTICS = [
  'min', 'max', 'range', 'sum', 'sumOfSquares', 'mean', 'median',
  'populationVariance', 'sampleVariance', 'populationStdDev', 'sampleStdDev',
  'standardError', 'coefficientOfVariation', 'meanAbsoluteDeviation', 'medianAbsoluteDeviation',
  'geometricMean', 'harmonicMean', 'populationSkewness', 'sampleSkewness',
  'populationExcessKurtosis', 'sampleExcessKurtosis', 'iqr'
];

export async function numericProfile(values, {
  percentiles = DEFAULT_PERCENTILES, bins = null, ratioScale = false, detail = 'full', includeHistogram = true
} = {}, checkpoint = DEFAULT_CHECKPOINT) {
  const n = values.length;
  const metrics = {count: scalar(n), zeroCount: scalar(0), positiveCount: scalar(0), negativeCount: scalar(0)};
  const noDistribution = {quantiles: [], histogram: null, box: null, duplicates: null, modes: null, empirical: []};
  if (!n) {
    for (const key of STATISTICS) metrics[key] = absent('NO_OBSERVATIONS');
    return {metrics, ...noDistribution, constant: false, nearConstant: false};
  }
  let min = Infinity, max = -Infinity, anchor = values[0], positive = 0, negative = 0;
  for (let index = 0; index < n; index++) {
    const value = values[index];
    min = Math.min(min, value);
    max = Math.max(max, value);
    if (Math.abs(value) < Math.abs(anchor)) anchor = value;
    if (value > 0) positive++;
    else if (value < 0) negative++;
    if (index % SLICE === SLICE - 1) await checkpoint('scan');
  }
  const scale = exponentScale(Math.max(Math.abs(min), Math.abs(max)));
  const anchorScaled = anchor / scale;
  const sum = accumulator(), shifted = accumulator(), squares = accumulator();
  const logarithms = accumulator(), reciprocals = accumulator();
  let losesScaledTerm = false;
  for (let index = 0; index < n; index++) {
    const value = values[index], unit = value / scale;
    if (value !== 0 && Math.abs(unit) < 2 ** -1022) losesScaledTerm = true;
    sum.add(unit);
    shifted.add(unit - anchorScaled);
    squares.add(unit * unit);
    if (positive === n) {
      logarithms.add(Math.log(value));
      reciprocals.add(min / value);
    }
    if (index % SLICE === SLICE - 1) await checkpoint('scan');
  }
  const total = sum.result();
  const {normalizedMean, ...central} = losesScaledTerm || (negative && positive && Math.abs(total) <= 8 * n * Number.EPSILON) ?
    await exactTotals(values, scale, checkpoint) :
    {sum: scaled(total, scale), mean: scaled(total / n, scale), normalizedMean: {value: total / n}};
  const center = shifted.result() / n;
  const maxDeviation = Math.max(Math.abs(min / scale - anchorScaled - center),
    Math.abs(max / scale - anchorScaled - center));
  const second = accumulator(), third = accumulator(), fourth = accumulator(), absolute = accumulator();
  if (maxDeviation > 0) {
    for (let index = 0; index < n; index++) {
      const difference = (values[index] / scale - anchorScaled - center) / maxDeviation;
      const powerTwo = difference * difference;
      second.add(powerTwo);
      third.add(powerTwo * difference);
      fourth.add(powerTwo * powerTwo);
      absolute.add(Math.abs(difference));
      if (index % SLICE === SLICE - 1) await checkpoint('moments');
    }
  }
  const m2 = second.result() / n;
  const populationSD = maxDeviation * Math.sqrt(m2);
  const sampleSD = n >= 2 ? maxDeviation * Math.sqrt(second.result() / (n - 1)) : null;
  const skew = m2 ? (third.result() / n) / (m2 * Math.sqrt(m2)) : null;
  const excess = m2 ? (fourth.result() / n) / (m2 * m2) - 3 : null;
  const insufficient = absent('INSUFFICIENT_OBSERVATIONS');
  const constant = absent('CONSTANT_OBSERVATIONS');
  const nonpositive = absent('NONPOSITIVE_OBSERVATION');
  const unavailable = absent('NOT_REQUESTED');
  Object.assign(metrics, central, {
    zeroCount: scalar(n - positive - negative), positiveCount: scalar(positive), negativeCount: scalar(negative),
    min: scalar(min), max: scalar(max), range: scalar(max - min),
    sumOfSquares: squared(Math.sqrt(squares.result()), scale),
    populationVariance: squared(populationSD, scale),
    populationStdDev: scaled(populationSD, scale),
    sampleVariance: n >= 2 ? squared(sampleSD, scale) : insufficient,
    sampleStdDev: n >= 2 ? scaled(sampleSD, scale) : insufficient,
    standardError: n >= 2 ? scaled(sampleSD / Math.sqrt(n), scale) : insufficient,
    meanAbsoluteDeviation: scaled(maxDeviation * (absolute.result() / n), scale),
    coefficientOfVariation: !ratioScale ? absent('RATIO_SCALE_REQUIRED') :
      n < 2 ? insufficient : normalizedMean.value === null ? absent('OVERFLOW') :
        normalizedMean.value === 0 ? absent('ZERO_MEAN') :
        scalar((sampleSD / Math.abs(normalizedMean.value)) * 100),
    geometricMean: positive !== n ? nonpositive :
      scalar(min === max ? min : Math.min(max, Math.max(min, Math.exp(logarithms.result() / n)))),
    harmonicMean: positive !== n ? nonpositive :
      scalar(min === max ? min : Math.min(max, min / (reciprocals.result() / n))),
    populationSkewness: skew === null ? constant : scalar(skew),
    sampleSkewness: n < 3 ? insufficient : skew === null ? constant : scalar(skew * Math.sqrt(n * (n - 1)) / (n - 2)),
    populationExcessKurtosis: excess === null ? constant : scalar(excess),
    sampleExcessKurtosis: n < 4 ? insufficient : excess === null ? constant :
      scalar(((n - 1) * ((n + 1) * excess + 6)) / ((n - 2) * (n - 3))),
    median: unavailable, iqr: unavailable, medianAbsoluteDeviation: unavailable
  });
  const flags = {constant: min === max,
    nearConstant: min !== max && (max / scale - min / scale) <= 32 * Number.EPSILON};
  if (detail === 'summary') return {metrics, ...noDistribution, ...flags};
  await checkpoint('sort');
  values.sort();
  await checkpoint('sort');
  const {medians, ...distributionResult} = await distribution(values, bins, percentiles, checkpoint, includeHistogram);
  Object.assign(metrics, medians);
  return {metrics, ...distributionResult, ...flags};
}
