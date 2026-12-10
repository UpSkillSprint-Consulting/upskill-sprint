const {test} = require('node:test');
const assert = require('node:assert/strict');

test('portable kit preserves signed-zero history, lineage, configuration, and actual export across six archive cases', async () => {
  const {buildPortabilityQualification, verifyPortabilityQualification, archiveSha256} =
    await import('../scripts/pyplot-fixtures/workspace-portability-qualification.mjs');
  const {archives, expected} = await buildPortabilityQualification();
  // Exercise the form of the manifest that is transferable between devices.
  const transferred = JSON.parse(JSON.stringify(expected));
  const full = transferred.archives['current.ppw'].evidence;
  const [historical, edited] = full.ranges;
  assert.deepEqual(historical.range.columns[1].values, [{$numeric:'-0'}, Number.MIN_VALUE, Number.MAX_VALUE, null]);
  assert.deepEqual(historical.range.columns[2].values, ['East', 'West', 'East', null]);
  assert.deepEqual(historical.range.columns[3].values, [20454, 20455, 20456, null]);
  assert.deepEqual(historical.range.columns[4].values, [true, false, true, null]);
  assert.equal(edited.range.columns[1].values[1], 23);
  assert.deepEqual(historical.range.rowIds, edited.range.rowIds);
  assert.equal(full.lineage.sources.length, 2);
  assert.deepEqual(full.explorer.rowIds, [historical.range.rowIds[2], historical.range.rowIds[1], historical.range.rowIds[0]]);
  assert.equal(full.analysis.rows.length, 3);
  const result = await verifyPortabilityQualification(transferred, name => archives.get(name));
  assert.deepEqual(result.states.map(state => state.result), [
    'restored and re-exported', 'restored and re-exported', 'restored and re-exported',
    'restored and re-exported', 'rejected without changing the active graph', 'rejected without changing the active graph'
  ]);
  const exported = await verifyPortabilityQualification(transferred, null, {roundTrip: result.reexport});
  assert.equal(exported.states[0].fingerprint, transferred.archives['current.ppw'].normalizedFingerprint);
  assert.equal(exported.states[0].sha256, await archiveSha256(result.reexport));
});
