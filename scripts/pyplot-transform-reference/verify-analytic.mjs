import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const fixture = JSON.parse(readFileSync(
  new URL('../../tests/fixtures/pyplot-reference/phase18-r.json', import.meta.url), 'utf8'));
const cases = new Map(fixture.cases.map(item => [item.id, item]));
const data = new Map(fixture.datasets.map(dataset => [dataset.id, dataset]));
let exactMatches = 0;
let numericalMatches = 0;
let maxAbsoluteError = 0;
let maxRelativeError = 0;

function exact(actual, expected, label) {
  assert.deepEqual(actual, expected, label);
  exactMatches++;
}

function near(actual, expected, label) {
  const error = Math.abs(actual - expected);
  const bound = 2e-13 + 2e-12 * Math.abs(expected);
  assert.ok(Number.isFinite(actual) && error <= bound, label);
  maxAbsoluteError = Math.max(maxAbsoluteError, error);
  if (expected !== 0) maxRelativeError = Math.max(maxRelativeError, error / Math.abs(expected));
  numericalMatches++;
}

for (const [id, selectedRows] of [
  ['filter_marketing_threshold', [0, 2]],
  ['filter_marketing_groups', [0, 2, 3]],
  ['sort_multikey_null_last', [5, 4, 2, 1, 0, 3]]
]) {
  exact(cases.get(id).expected.sourceRows, selectedRows, id);
}

const expectedTiny = [-1, 0, 1];
const expectedMinMax = [0, .5, 1];
for (const [id, values] of [
  ['scale_subnormal', expectedTiny], ['scale_large_range', expectedMinMax]
]) {
  const actual = cases.get(id).expected.values;
  for (const [index, value] of values.entries()) exact(actual[index], value, id);
}

// The deltas sum to 128 and their squares sum to 5856. Centering at the
// first observation avoids rounding a mean at the original 2^48 scale.
const offset = cases.get('scale_large_offset').expected.values;
const exactMeanDelta = 128 / 5;
const sampleSD = Math.sqrt((5856 - 128 * 128 / 5) / 4);
for (const [index, delta] of [0, 8, 20, 36, 64].entries()) {
  near(offset[index], (delta - exactMeanDelta) / sampleSD, 'large offset Z score ' + index);
}
near(cases.get('math_boxCoxNearZero').expected.values[1], Math.LN2, 'Box-Cox lambda approaches zero');
near(cases.get('math_yeoJohnsonNearZero').expected.values[3], Math.LN2, 'Yeo-Johnson lambda approaches zero');
near(cases.get('math_yeoJohnsonNearTwo').expected.values[1], -Math.LN2, 'Yeo-Johnson lambda approaches two');
exact(cases.get('scale_mixed_magnitude_minmax').expected.values,
  [0, 1e-20, 1e308], 'affine identity preserves independently representable small values');
exact(cases.get('scale_mixed_magnitude_center').expected.values[2],
  2e-20 / 3, 'finite centered residual after cancellation');

const grades = data.get('typed_keys').rows.map(row => row[0]);
exact(grades.slice(0, 6), [1, '1', true, '001', 0, -0], 'typed fixture values');
exact(grades.slice(6, 8), ['\u00e9', 'e\u0301'], 'Unicode code-point identities');
exact(cases.get('pivot_sum').expected.rows, [['A', 10, 9], ['B', null, 5]], 'pivot duplicate sums');
exact(cases.get('pivot_first').expected.rows[0], ['A', 3, 9], 'pivot first in source order');
exact(cases.get('pivot_last').expected.rows[0], ['A', 7, 9], 'pivot last in source order');
exact(cases.get('impute_linear').expected.values, [10, 15, 30, null, null, 7, 9],
  'linear interpolation using nonuniform coordinates without extrapolation');

console.log(JSON.stringify({environment: 'analytic formulas', exactMatches, numericalMatches,
  maxAbsoluteError, maxRelativeError, divergences: 0}));
