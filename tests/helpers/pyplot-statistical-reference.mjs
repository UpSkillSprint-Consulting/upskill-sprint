import assert from 'node:assert/strict';

// Independent tolerances from the Phase 1.7 reference protocol. Keep these
// outside the production method registry so a change there cannot loosen tests.
const numeric = Object.freeze({ relative: 2e-12, absolute: 8 * Number.MIN_VALUE });
const exact = 'exact';
const policies = {
  summary: {
    min: exact, max: exact, sum: numeric, mean: numeric,
    populationVariance: numeric, sampleVariance: numeric,
    populationStdDev: numeric, sampleStdDev: numeric,
  },
  histogram: { boundary: numeric, count: exact },
  quantiles: { probability: exact, endpoint: exact, estimate: numeric },
  'paired-alignment': { sourceIndices: exact, x: exact, y: exact, exclusions: exact },
  'empirical-distribution': { threshold: exact, count: exact, proportion: exact },
};

export function createReferenceHarness() {
  const statistics = {};
  return {
    compare(method, field, actual, expected, label) {
      assert.ok(Object.hasOwn(policies, method) && Object.hasOwn(policies[method], field),
        'Missing independent comparison policy for ' + method + '.' + field);
      const policy = policies[method][field];
      const summary = statistics[method] ??= { exact: 0, numerical: 0, maxToleranceRatio: 0 };
      if (policy === exact || expected === null) {
        assert.deepEqual(actual, expected, label);
        summary.exact++;
        return;
      }
      assert.ok(Number.isFinite(actual) && Number.isFinite(expected), label + ' requires finite numbers');
      const allowance = policy.absolute + policy.relative * Math.abs(expected);
      const error = Math.abs(actual - expected);
      assert.ok(error <= allowance, label + ' expected ' + expected + ', got ' + actual + ', allowance ' + allowance);
      summary.numerical++;
      summary.maxToleranceRatio = Math.max(summary.maxToleranceRatio, error / allowance);
    },
    report() { return structuredClone(statistics); },
  };
}

export function fixtureData(fixture) {
  if (!fixture.generator) return Float64Array.from(fixture.values);
  const {count, seed, modulo} = fixture.generator;
  let state = seed;
  return Float64Array.from({length: count}, () => {
    state = (state * 48271) % 2147483647;
    return state % modulo;
  });
}

