import {createWorkerService} from '../../pyplot/core/worker-service.mjs';

function requireEvidence(condition, message) {
  if (!condition) throw new Error(message);
}

// JSON has no signed zero. Preserve it in transferable evidence and comparisons.
function canonical(value) {
  if (Object.is(value, -0)) return {$numeric: '-0'};
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

const ws = (worker, action, args = {}) => worker('workspacePersistence', {action, ...args});
const pin = dataset => ({datasetId: dataset.id, version: dataset.version});
const select = (worker, dataset) => worker('manageDatasets', {action: 'select', pin: {id: dataset.id, version: dataset.version}});
const register = (worker, name, columns, rows) => worker('register', {input: {name, source: {kind: 'sample'}, columns, rows}});
const column = (name, type) => ({name, type});
const equal = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
const digest = bytes => crypto.subtle.digest('SHA-256', bytes);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const archiveMagicBytes = new TextEncoder().encode('PYPLOTWS1\n').length;
const archiveHeaderBytes = archiveMagicBytes + 4 + 32;

export async function archiveSha256(blob) {
  const result = await digest(await blob.arrayBuffer());
  return hex(new Uint8Array(result));
}

async function legacyArchive(blob) {
  const source = new Uint8Array(await blob.arrayBuffer());
  const header = source.slice(0, archiveHeaderBytes);
  const fields = new DataView(header.buffer);
  const oldLength = fields.getUint32(archiveMagicBytes);
  const {mode, datasetGraph, configuration, frames} = JSON.parse(new TextDecoder().decode(
    source.subarray(archiveHeaderBytes, archiveHeaderBytes + oldLength)));
  const manifest = new TextEncoder().encode(JSON.stringify({version: 1, kind: mode, datasetGraph, configuration, frames}));
  fields.setUint32(archiveMagicBytes, manifest.length);
  header.set(new Uint8Array(await digest(manifest)), archiveMagicBytes + 4);
  return new Blob([header, manifest, source.subarray(archiveHeaderBytes + oldLength)]);
}

async function observationEvidence(worker, {pins, lineagePin, configuration}) {
  const ranges = pins.map(p => {
    const metadata = worker('metadata', p);
    return {
      metadata: {id: metadata.id, version: metadata.version, name: metadata.name, source: metadata.source},
      range: worker('range', {...p, offset: 0, limit: metadata.rowCount, columnOffset: 0, columnLimit: metadata.columnCount})
    };
  });
  const {datasetPin, query} = configuration.explorer;
  const explorer = await worker('explorerPage', {...datasetPin, query});
  const preparation = await worker('analysisData', {action: 'prepare', request: configuration.provider});
  requireEvidence(typeof preparation.handle === 'string', 'The analytical preparation did not produce an exact output');
  const {rows} = await worker('analysisData', {action: 'page', handle: preparation.handle, offset: 0, limit: 20});
  const lineage = await worker('transform', {action: 'lineage', pin: lineagePin, row: 0});
  return canonical({
    ranges,
    explorer: {rowIds: explorer.rows.map(row => row.id), matching: explorer.total},
    analysis: {rows, diagnostics: preparation.diagnostics},
    lineage
  });
}

export async function buildPortabilityQualification() {
  let ordinal = 0;
  const source = createWorkerService({
    idFactory: () => `a4490000-0000-4000-8000-${String(++ordinal).padStart(12, '0')}`,
    clock: () => new Date('2026-01-01T00:00:00.000Z')
  });
  const primary = register(source, 'Synthetic measurements', [
    column('Key', 'integer'), column('Measurement', 'number'), column('Group', 'text'),
    column('Observation date', 'date'), column('Accepted', 'boolean'), column('Note', 'text')
  ], [
    [1, -0, 'East', 20454, true, 'Initial'],
    [2, Number.MIN_VALUE, 'West', 20455, false, ''],
    [3, Number.MAX_VALUE, 'East', 20456, true, 'Revised specimen'],
    [4, null, null, null, null, null]
  ]);
  const other = register(source, 'Synthetic controls', [column('Key', 'integer'), column('Control', 'number')],
    [[1, 11], [2, 12], [3, 13], [4, null]]);
  const unselected = register(source, 'Unrelated synthetic dataset', [column('Observation', 'text')], [['Unselected']]);
  const before = source('range', {...pin(primary), offset: 0, limit: 4});
  const chosen = primary.columns[1].id;
  const revised = await source('explorerEdit', {
    ...pin(primary), columnId: chosen, rowIndex: 1, rowId: before.rowIds[1], value: 23
  });
  const transformation = {
    schemaVersion: 1, operation: 'join', sourcePins: [pin(primary), pin(other)],
    parameters: {kind: 'inner', leftKeys: [primary.columns[0].id], rightKeys: [other.columns[0].id]},
    output: {name: 'Synthetic joined measurements'}
  };
  const preview = await source('transform', {action: 'preview', specification: transformation});
  const {outputPin} = await source('transform', {
    action: 'execute', token: preview.token, confirmed: true, requestKey: 'portability_join_qualification'
  });
  select(source, primary);

  const datasetPin = pin(primary);
  const selector = {schemaVersion: 1, analysisSchemaVersion: 1, analysisId: 'histogram', datasetPin,
    roles: {measurement: [chosen], group: [primary.columns[2].id]}};
  const requestedConfiguration = {
    explorer: {datasetPin, columnId: chosen, query: {
      filter: {columnId: chosen, state: 'valid'}, sort: {columnId: chosen, direction: 'desc'}
    }},
    selector,
    provider: {providerSchemaVersion: 1, selection: selector, rowSelection: {mode: 'range', offset: 0, count: 3},
      output: {kind: 'auto', delivery: 'bounded'}}
  };
  const capture = (mode, predicate = {}) => ws(source, 'capture', {
    mode, ...predicate, confirmed: true, configuration: requestedConfiguration
  });
  const complete = await capture('complete');
  const modeSelection = {datasetIds: [outputPin.datasetId]};
  const selected = await capture('selected', modeSelection);
  const configurationOnly = await capture('configuration');
  const commonPins = [pin(primary), pin(revised), pin(other), outputPin];
  const define = async (snapshot, mode, pins, datasetCount, subset = {}) => ({
    mode,
    datasetCount,
    archiveFingerprint: snapshot.fingerprint,
    normalizedFingerprint: snapshot.fingerprint,
    pins,
    ...subset,
    evidence: await observationEvidence(source, {pins, lineagePin: outputPin, configuration: complete.configuration})
  });
  const full = await define(complete, 'complete', [...commonPins, pin(unselected)], 4);
  const selectedExpected = await define(selected, 'selected', commonPins, 3, modeSelection);
  const configurationExpected = await define(configurationOnly, 'configuration', full.pins, 0);
  const legacy = await legacyArchive(complete.blob);
  const legacyFingerprint = hex(new Uint8Array(await legacy.slice(archiveMagicBytes + 4, archiveHeaderBytes).arrayBuffer()));
  const corrupt = new Uint8Array(await complete.blob.arrayBuffer());
  corrupt[corrupt.length - 1] ^= 1;
  const archivePairs = [
    ['current.ppw', complete.blob, full],
    ['legacy.ppw', legacy, {...full, legacy: true, archiveFingerprint: legacyFingerprint}],
    ['selected.ppw', selected.blob, selectedExpected],
    ['configuration.ppw', configurationOnly.blob, configurationExpected],
    ['corrupt.ppw', new Blob([corrupt]), {error: 'CORRUPT_WORKSPACE'}],
    ['truncated.ppw', complete.blob.slice(0, archiveHeaderBytes + 1), {error: 'INVALID_WORKSPACE_PAYLOAD'}]
  ];
  const archives = new Map();
  const expected = {configuration: canonical(complete.configuration), activePin: datasetPin, lineagePin: outputPin, archives: {}};
  for (const [name, blob, evidence] of archivePairs) {
    archives.set(name, blob);
    expected.archives[name] = {...evidence, byteLength: blob.size, sha256: await archiveSha256(blob)};
  }
  return {archives, expected};
}

async function expectRejection(operation, code) {
  try {
    await operation();
  } catch (error) {
    requireEvidence(error.code === code, `Expected ${code}; received ${error.code ?? error.name}`);
    return;
  }
  throw new Error(`Expected ${code}; archive was accepted`);
}

export async function verifyPortabilityQualification(expected, getArchive, {roundTrip} = {}) {
  const states = [];
  const verify = async (name, {baseline, returned} = {}) => {
    const item = expected.archives[name];
    const source = returned ?? await getArchive(name);
    const sourceHash = await archiveSha256(source);
    if (!returned) requireEvidence(sourceHash === item.sha256 && source.size === item.byteLength, `${name} transfer changed the supplied bytes`);
    // Deny any access to a storage adapter throughout qualification.
    const worker = createWorkerService({portableImportsEnabled: true, persistenceOwner: () => 'portability-qualification',
      localStorageFactory() { throw new Error('Portability must not open persistent storage'); }});
    if (baseline) await ws(worker, 'importPortable', {blob: baseline, confirmed: true});
    if (item.error) {
      const prior = await ws(worker, 'capture', {confirmed: true});
      await expectRejection(() => ws(worker, 'importPortable', {blob: source, confirmed: true}), item.error);
      const after = await ws(worker, 'capture', {confirmed: true});
      requireEvidence(prior.fingerprint === after.fingerprint, `${name} changed the active graph after a rejected import`);
      requireEvidence(sourceHash === await archiveSha256(source), `${name} changed its source bytes`);
      states.push({name, sha256: sourceHash, result: 'rejected without changing the active graph', error: item.error});
      return;
    }
    let dependencyFingerprint;
    if (item.mode === 'configuration') {
      const empty = createWorkerService({portableImportsEnabled: true});
      await expectRejection(() => ws(empty, 'importPortable', {blob: source, confirmed: true}), 'UNKNOWN_DATASET');
      dependencyFingerprint = (await ws(worker, 'capture', {confirmed: true})).fingerprint;
    }
    const inspection = await ws(worker, 'inspectPortable', {blob: source});
    const archiveFingerprint = returned ? item.normalizedFingerprint : item.archiveFingerprint;
    requireEvidence(inspection.mode === item.mode && inspection.datasetCount === item.datasetCount &&
      inspection.fingerprint === archiveFingerprint, `${name} has the wrong archive mode, fingerprint or dataset count`);
    const restored = await ws(worker, 'importPortable', {blob: source, confirmed: true});
    requireEvidence(equal(restored.configuration, expected.configuration), `${name} changed Explorer, Selector or Analysis Data Provider settings`);
    requireEvidence(equal(restored.activePin, expected.activePin), `${name} changed the active historical dataset pin`);
    requireEvidence(equal(restored.datasets.map(dataset => dataset.id).sort(), [...new Set(item.pins.map(p => p.datasetId))].sort()),
      `${name} restored the wrong set of datasets`);
    const observed = await observationEvidence(worker, {pins: item.pins, lineagePin: expected.lineagePin, configuration: restored.configuration});
    requireEvidence(equal(observed, item.evidence), `${name} changed cells, dataset revisions, row IDs, lineage or analytical output`);
    if (item.mode === 'configuration') {
      const after = await ws(worker, 'capture', {confirmed: true});
      requireEvidence(after.fingerprint === dependencyFingerprint, 'Configuration import changed the dependency graph');
    }
    const reexport = await ws(worker, 'capture', {mode: item.mode, ...(item.datasetIds ? {datasetIds: item.datasetIds} : {}),
      configuration: restored.configuration, confirmed: true});
    requireEvidence(reexport.fingerprint === item.normalizedFingerprint, `${name} did not round trip at the expected fingerprint`);
    requireEvidence(sourceHash === await archiveSha256(source), `${name} changed its source bytes`);
    states.push({name: returned ? 'round-trip.ppw' : name, sha256: sourceHash, fingerprint: reexport.fingerprint,
      result: 'restored and re-exported'});
    return reexport.blob;
  };
  if (roundTrip) return {states, reexport: await verify('current.ppw', {returned: roundTrip})};
  const current = await getArchive('current.ppw');
  const reexport = await verify('current.ppw');
  await verify('legacy.ppw');
  await verify('selected.ppw');
  for (const name of ['configuration.ppw', 'corrupt.ppw', 'truncated.ppw']) await verify(name, {baseline: current});
  return {states, reexport};
}
