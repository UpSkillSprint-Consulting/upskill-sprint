const {test} = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./fixtures/pyplot-reference/phase19-r.json');

const errorCodes = {
  empty: 'REQUIRED_ROLE_MISSING',
  cardinality: 'PAIRING_CARDINALITY',
  'duplicate-role': 'DUPLICATE_ASSIGNMENT',
  'custom-reference': 'INVALID_CUSTOM_PAIR',
  'duplicate-pair': 'DUPLICATE_PAIR',
  'same-column': 'ROLE_CONFLICT',
  limit: 'PAIRING_LIMIT'
};
const fixtureSets = new Map(fixture.datasets.map(dataset => [dataset.id, dataset]));
const worker = import('../pyplot/core/worker-service.mjs');

async function selector() {
  const {createWorkerService} = await worker;
  const dispatch = createWorkerService();
  return {dispatch, run: (action, input) => dispatch('variableSelection', {action, ...input})};
}
function register(dispatch, inputs) {
  const dataset = dispatch('register', {input: {
    name: inputs.domain, source: {kind: 'sample'}, columns: inputs.columns.map(({key, ...column}) => column), rows: inputs.rows
  }});
  return {dataset, ids: new Map(inputs.columns.map(({key}, index) => [key, dataset.columns[index].id]))};
}
const pin = dataset => ({datasetId: dataset.id, version: dataset.version});
const rolesFor = (roles, ids) => Object.fromEntries(Object.entries(roles).map(([role, columns]) => [
  role, columns.map(column => {
    assert.ok(ids.has(column), 'Reference role points to a synthetic variable');
    return ids.get(column);
  })
]));
const rolePair = (pair, ids) => ({x: ids.get(pair.x), y: ids.get(pair.y)});
function specification(dataset, roles, analysisId, pairing, policies, options) {
  return {schemaVersion: 1, analysisId, analysisSchemaVersion: 1, datasetPin: pin(dataset), roles,
    ...(pairing ? {pairing} : {}), ...(policies ? {policies} : {}), ...(options ? {options} : {})};
}

test('Phase 1.9 independently generated exact pairing cases match worker plans', async t => {
  const {dispatch, run} = await selector();
  let assertions = 0;
  for (const input of fixture.pairingCases) await t.test(input.id, async () => {
    const roles = input.measurement ? {measurement: input.measurement} : {x: input.x, y: input.y};
    const keys = [...new Set(Object.values(roles).flat().concat((input.custom ?? []).flatMap(pair => [pair.x, pair.y])))];
    const {dataset, ids} = register(dispatch, {domain: 'Pairing oracle', columns: keys.map(key => ({key, name:key,type:'number'})),
      rows:[keys.map((key, index) => index)]});
    const pairing = {mode:input.mode, ...(input.custom ? {pairs:input.custom.map(pair => rolePair(pair, ids))} : {})};
    const spec = specification(dataset, rolesFor(roles, ids), input.measurement ? 'correlation' : 'scatter', pairing);
    const observed = await run('pair', {specification:spec, limit:256});
    if (input.expected.error) {
      assert.equal(observed.status, 'invalid');
      assert.ok(observed.errors.some(error => error.code === errorCodes[input.expected.error]), JSON.stringify(observed.errors));
      assertions += 2;
      if (input.expected.expectedCount) {
        assert.ok(observed.errors.some(error => error.message.includes(String(input.expected.expectedCount))));
        assert.equal(observed.pairingSummary.pairs.length, 0);
        assertions += 2;
      }
    } else {
      assert.notEqual(observed.status, 'invalid', JSON.stringify(observed.errors));
      assert.equal(observed.pairingSummary.pairCount, input.expected.pairCount);
      assert.equal(observed.pairingSummary.truncated, false);
      for (const [index, pair] of input.expected.pairs.entries()) {
        assert.deepEqual(observed.pairingSummary.pairs[index], rolePair(pair, ids));
      }
      assertions += 3 + input.expected.pairCount;
    }
    dispatch('delete', {id:dataset.id,version:dataset.version});
  });
  t.diagnostic(JSON.stringify({oracle:fixture.reference, cases:fixture.pairingCases.length, assertions}));
});

test('Phase 1.9 independently counted pairwise and listwise eligibility matches worker diagnostics', async t => {
  let assertions = 0;
  for (const input of fixture.eligibilityCases) await t.test(input.id, async () => {
    const {dispatch, run} = await selector(), source = fixtureSets.get(input.dataset);
    let {dataset, ids} = register(dispatch, source);
    if (input.dataset === 'historical') {
      dispatch('manageDatasets', {action:'rename',pin:{id:dataset.id,version:dataset.version},name:'After rename'});
      assert.equal(dispatch('metadata', pin(dataset)).name, source.domain);
      assert.equal(dispatch('metadata', {...pin(dataset),version:2}).name, 'After rename');
      assertions += 2;
    }
    if (input.dataset === 'derived') {
      const transformation = {schemaVersion:1,operation:'columns',sourcePins:[pin(dataset)],
        parameters:{action:'keep',columnIds:dataset.columns.map(column => column.id)},output:{name:'Derived selection fixture'}};
      const preview = await dispatch('transform', {action:'preview',specification:transformation});
      const derived = await dispatch('transform', {action:'execute',token:preview.token,confirmed:true,requestKey:'phase19_reference_derived'});
      dataset = dispatch('metadata', derived.outputPin);
      assert.equal(dataset.source.kind, 'derived');
      ids = new Map(source.columns.map(({key}, index) => [key, dataset.columns[index].id]));
      assertions++;
    }
    const roles = rolesFor(input.roles, ids), policy = input.policy === 'pairwise' ? 'pairwise-complete' : 'listwise-complete';
    const spec = specification(dataset, roles, 'scatter', {mode:input.mode}, {missingValues:policy});
    const selection = await run('validate', {specification:spec});
    assert.equal(selection.status, 'valid', JSON.stringify(selection.errors));
    const {diagnostics:actual} = selection;
    assert.equal(actual.mode, input.expected.mode);
    assert.equal(actual.examinedRows, input.expected.examinedRows);
    assert.equal(actual.totalRows, input.expected.totalRows);
    assert.equal(actual.pairs.length, input.expected.pairs.length);
    assertions += 5;
    for (const [index, expected] of input.expected.pairs.entries()) {
      const pair = actual.pairs[index], idsOnly = rolePair(expected, ids);
      assert.equal(pair.x, idsOnly.x);
      assert.equal(pair.y, idsOnly.y);
      assert.equal(pair.eligible, expected.eligible);
      assert.equal(pair.excluded, expected.excluded);
      assert.deepEqual(pair.counts, expected.counts);
      assert.ok(!Object.hasOwn(pair, 'rowIndices'));
      assertions += 6;
    }
    const exported = await run('serialize', {specification:spec});
    assert.equal(exported.status, 'valid');
    const reopened = await run('restore', {serialized:exported.serialized});
    assert.equal(reopened.status, 'valid', JSON.stringify(reopened.errors));
    assert.deepEqual(reopened.specification, selection.specification);
    assert.deepEqual(reopened.pairingSummary, selection.pairingSummary);
    assert.deepEqual(reopened.diagnostics, actual);
    assert.equal(dispatch('metadata', pin(dataset)).version, dataset.version);
    assertions += 6;
  });
  t.diagnostic(JSON.stringify({oracle:fixture.reference, cases:fixture.eligibilityCases.length, assertions}));
});

const constraintInputs = {
  'analytic-weight': {analysisId:'regression', roles:{response:['wait'],continuousPredictor:['load'],weight:['weight']},
    options:{weightType:'analytical'}},
  frequency: {analysisId:'histogram',roles:{measurement:['quantity'],frequency:['frequency']}},
  'sample-size': {analysisId:'binomial',roles:{defectiveCount:['defective'],sampleSize:['sample']}},
  'defective-over-size': {analysisId:'binomial',roles:{defectiveCount:['defective'],sampleSize:['sample']}},
  'defects-can-exceed-size': {analysisId:'count-exposure',roles:{defectCount:['defect'],exposure:['exposure']}},
  'positive-exposure': {analysisId:'count-exposure',roles:{defectCount:['defect'],exposure:['exposure']}},
  'temporal-order': {analysisId:'sequence',roles:{measurement:['actual'],time:['time']},options:{timeTies:'warn'}}
};
test('Phase 1.9 independent weight, count, exposure and temporal constraints agree with role diagnostics', async t => {
  let assertions = 0;
  for (const input of fixture.constraintCases) await t.test(input.id, async () => {
    const {dispatch, run} = await selector(), {dataset, ids} = register(dispatch, fixtureSets.get(input.dataset));
    const {analysisId, roles, options} = constraintInputs[input.id];
    const spec = specification(dataset, rolesFor(roles, ids), analysisId, undefined, undefined, options);
    const selection = await run('validate', {specification:spec});
    const {diagnostics} = selection;
    assert.equal(diagnostics.mode, 'exact', JSON.stringify(selection.errors));
    const observed = diagnostics.roleChecks.find(role => role.roleId === input.role);
    assert.ok(observed, 'Diagnostic reports the selected role');
    assertions += 2;
    if (input.id === 'defective-over-size') {
      assert.deepEqual(observed.examples.map(item => item.sourceRow - 1), input.violations);
      assert.equal(diagnostics.crossChecks.defectivesExceedSampleSize, input.exceedsSampleSize.length);
      assert.deepEqual(diagnostics.crossChecks.examples.map(item => item.sourceRow - 1), input.exceedsSampleSize);
      assert.equal(diagnostics.crossChecks.notEvaluable, input.missing.length);
      assertions += 4;
    } else if (input.id === 'temporal-order') {
      assert.equal(observed.duplicates, input.duplicateCount);
      assert.equal(observed.decreasingRows, input.decreases);
      assert.equal(observed.unresolved, input.unresolved.length);
      assert.ok(selection.warnings.some(warning => warning.code === 'DUPLICATE_TIME'));
      assert.ok(selection.warnings.some(warning => warning.code === 'TIME_DECREASES'));
      assertions += 5;
    } else {
      assert.equal(observed.violations, input.violations.length);
      assert.deepEqual(observed.examples.map(item => item.sourceRow - 1), input.violations);
      assertions += 2;
    }
    if (input.legitimateAboveSample) {
      assert.ok(input.legitimateAboveSample.length > 0);
      assert.ok(observed.examples.every(item => !input.legitimateAboveSample.includes(item.sourceRow - 1)));
      assert.equal(diagnostics.crossChecks.defectivesExceedSampleSize, 0);
      assertions += 3;
    }
    if (input.missing && input.id !== 'defective-over-size') {
      assert.equal(observed.missing, input.missing.length);
      assertions++;
    }
  });
  t.diagnostic(JSON.stringify({oracle:fixture.reference, cases:fixture.constraintCases.length, assertions}));
});
