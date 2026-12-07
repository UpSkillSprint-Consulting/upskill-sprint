import {DataError, datasetReader} from './dataset.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {checkFields, normalizeValidationPolicy, VALIDATION_VERSION} from './validation-policy.mjs';
import {createInference, createObservationValidator, VALIDATION_REASONS} from './validation-values.mjs';

const SAMPLE_ROWS = 512;
const DETAIL_ROWS = 40;
const DETAIL_TEXT = 256;
const PAUSE_EVERY = 1024;
const defaultPolicy = normalizeValidationPolicy();
const baseFields = ['datasetId', 'version'];
const states = ['valid', 'missing', 'invalid', 'censored', 'unresolved'];
const countsOf = () => ({valid: 0, missing: 0, invalid: 0, censored: 0, unresolved: 0});
const fail = (code, message) => { throw new DataError(code, message); };
const abort = signal => { if (signal?.aborted) fail('ABORTED', 'Validation cancelled'); };
const ratio = (count, divisor) => divisor ? count / divisor : null;

function bounded(value, min, max, name) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fail('INVALID_VALIDATION_REQUEST', 'Invalid ' + name);
  }
  return value;
}

function pin(registry, args, fields) {
  checkFields(args, [...baseFields, ...fields]);
  if (typeof args.datasetId !== 'string' || args.datasetId.length > 4096) fail('INVALID_VALIDATION_REQUEST', 'Invalid dataset ID');
  return registry.get(args.datasetId, bounded(args.version, 1, Number.MAX_SAFE_INTEGER, 'dataset version'));
}

function columnIndices(dataset, ids) {
  if (ids === undefined) return dataset.columns.map((_, index) => index);
  if (!Array.isArray(ids) || !ids.length || ids.length > dataset.columnCount || new Set(ids).size !== ids.length) {
    fail('INVALID_VALIDATION_REQUEST', 'Select distinct columns');
  }
  const indices = new Map(dataset.columns.map((column, index) => [column.id, index]));
  return Array.from(ids, id => {
    if (!indices.has(id)) fail('UNKNOWN_COLUMN', 'Column not found');
    return indices.get(id);
  });
}

function workProgress(total, signal, onProgress) {
  let lastYield = -Infinity;
  let lastProgress = -Infinity;
  return {
    async check(completed) {
      abort(signal);
      const now = performance.now();
      if (now - lastProgress >= 250) {
        onProgress?.(completed, total);
        lastProgress = now;
      }
      if (now - lastYield >= 10) {
        await yieldToEventLoop();
        lastYield = performance.now();
        abort(signal);
      }
    },
    finish() {
      abort(signal);
      if (total) onProgress?.(total, total);
    }
  };
}

function numericalWarnings(counts, inference, unusedLevels) {
  const warnings = [];
  if (counts.invalid || counts.unresolved) warnings.push('REVIEW_OBSERVATIONS');
  if (inference.type === 'mixed' || inference.ambiguous) warnings.push('AMBIGUOUS_INFERENCE');
  if (unusedLevels) warnings.push('UNUSED_LEVELS');
  return warnings;
}

async function scan(dataset, indices, {inferenceOnly = false, signal, onProgress, policyOverride} = {}) {
  abort(signal);
  const reader = datasetReader(dataset);
  const rows = dataset.rowCount;
  const sampled = Math.min(rows, SAMPLE_ROWS);
  const exactRows = inferenceOnly ? 0 : rows;
  const progress = workProgress(indices.length * (sampled + exactRows), signal, onProgress);
  const columns = [];
  const counts = countsOf();
  let completed = 0;
  for (const index of indices) {
    const column = dataset.columns[index];
    const policy = policyOverride ?? column.validationPolicy ?? dataset.validationPolicy ?? defaultPolicy;
    const inference = createInference({...column, type: reader.storedType(index)}, policy);
    for (let j = 0; j < sampled; j++) {
      const position = sampled < 2 ? 0 : Math.floor(j * (rows - 1) / (sampled - 1));
      inference.observe(reader.value(position, index));
      if (++completed % PAUSE_EVERY === 0) await progress.check(completed);
    }
    const inferred = inference.finish(rows);
    const description = {columnId: column.id, declaredType: column.type, inference: inferred, policy};
    if (inferenceOnly) {
      columns.push(description);
      continue;
    }
    const validate = createObservationValidator(column, policy, reader.storedType(index));
    const classified = countsOf();
    const reasons = Object.create(null);
    const unused = new Set(column.levels);
    for (let row = 0; row < rows; row++) {
      const value = reader.value(row, index);
      const result = validate(value);
      classified[result.state]++;
      if (result.reason) reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
      if (result.state === 'valid' && unused.size) unused.delete(value);
      if (++completed % PAUSE_EVERY === 0) await progress.check(completed);
    }
    for (const state of states) counts[state] += classified[state];
    const eligible = rows - classified.missing - classified.censored;
    columns.push({...description, counts: classified, reasons,
      eligible, compatibleFraction: ratio(classified.valid, eligible),
      fractions: Object.fromEntries(states.map(state => [state, ratio(classified[state], rows)])),
      allMissing: rows > 0 && classified.missing === rows,
      unusedLevelCount: unused.size, warnings: numericalWarnings(classified, inferred, unused.size)});
  }
  progress.finish();
  return {
    algorithmVersion: VALIDATION_VERSION, datasetId: dataset.id, version: dataset.version, rows,
    totalColumns: dataset.columnCount, columns, counts: inferenceOnly ? null : counts,
    cellsEvaluated: inferenceOnly ? 0 : rows * indices.length, complete: !inferenceOnly,
    datasetComplete: !inferenceOnly && indices.length === dataset.columnCount
  };
}

export function createValidationService(registry) {
  let cached = null;
  return Object.freeze({
    invalidate() { cached = null; },
    async summary(request, {signal, onProgress} = {}) {
      const dataset = pin(registry, request, ['columnIds', 'policy', 'inferenceOnly']);
      if (request.inferenceOnly !== undefined && typeof request.inferenceOnly !== 'boolean') {
        fail('INVALID_VALIDATION_REQUEST', 'Inference-only must be Boolean');
      }
      const indices = columnIndices(dataset, request.columnIds);
      const policyOverride = request.policy === undefined ? undefined : normalizeValidationPolicy(request.policy);
      const key = JSON.stringify([dataset.id, dataset.version, indices, request.inferenceOnly === true,
        policyOverride, Object.is(policyOverride?.detectionLimit, -0)]);
      abort(signal);
      if (cached?.key === key) return {...cached.result, cached: true};
      const result = await scan(dataset, indices, {inferenceOnly: request.inferenceOnly, signal, onProgress, policyOverride});
      abort(signal);
      cached = {key, result};
      return {...result, cached: false};
    },
    async inspect(request, {signal, onProgress} = {}) {
      const dataset = pin(registry, request, ['columnId', 'offset', 'limit', 'states', 'policy', 'proposedColumn']);
      const [index] = columnIndices(dataset, [request.columnId]);
      const column = request.proposedColumn === undefined ? dataset.columns[index] :
        proposed(registry, dataset, request.columnId, request.proposedColumn).columns[index];
      const reader = datasetReader(dataset);
      const offset = bounded(request.offset ?? 0, 0, dataset.rowCount, 'row offset');
      const limit = bounded(request.limit ?? DETAIL_ROWS, 1, DETAIL_ROWS, 'page limit');
      const selected = request.states ?? ['invalid', 'unresolved', 'censored'];
      if (!Array.isArray(selected) || !selected.length || selected.length > states.length ||
          Array.from(selected).some(state => !states.includes(state))) {
        fail('INVALID_VALIDATION_REQUEST', 'Select supported observation classifications');
      }
      const policy = request.policy === undefined ? column.validationPolicy ?? dataset.validationPolicy ?? defaultPolicy : normalizeValidationPolicy(request.policy);
      const validate = createObservationValidator(column, policy, reader.storedType(index));
      const progress = workProgress(dataset.rowCount - offset, signal, onProgress);
      const observations = [];
      let rowIndex = offset;
      for (; rowIndex < dataset.rowCount && observations.length < limit; rowIndex++) {
        if ((rowIndex - offset) % PAUSE_EVERY === 0) await progress.check(rowIndex - offset);
        const value = reader.value(rowIndex, index);
        const result = validate(value);
        if (!selected.includes(result.state)) continue;
        const truncated = typeof value === 'string' && value.length > DETAIL_TEXT;
        observations.push({rowIndex, rowId: reader.rowId(rowIndex),
          value: truncated ? value.slice(0, DETAIL_TEXT) : value, truncated,
          ...result, explanation: VALIDATION_REASONS[result.reason] ?? ''});
      }
      abort(signal);
      return {datasetId: dataset.id, version: dataset.version, columnId: column.id,
        observations, nextOffset: rowIndex < dataset.rowCount ? rowIndex : null};
    },
    async revision(request, {signal, onProgress} = {}) {
      const dataset = pin(registry, request, ['columnId', 'change', 'apply']);
      if (typeof request.apply !== 'boolean') fail('INVALID_VALIDATION_REQUEST', 'Specify preview or apply');
      const [index] = columnIndices(dataset, [request.columnId]);
      const next = proposed(registry, dataset, request.columnId, request.change);
      const result = await scan(next, [index], {signal, onProgress});
      abort(signal);
      if (!request.apply) return {datasetId: dataset.id, version: dataset.version, validation: {...result, version: dataset.version}};
      const committed = registry.commitMetadata(next);
      cached = null;
      return {dataset: committed, validation: result};
    },
    async revisePatch(id, version, patch, {signal, onProgress} = {}) {
      const next = registry.prepareMetadata(id, version, patch);
      const changed = (patch.columns ?? []).filter(change =>
        ['type', 'roles', 'levels', 'validationPolicy'].some(key => Object.hasOwn(change, key))).map(change => change.id);
      const validation = patch.validationPolicy !== undefined ? await scan(next, columnIndices(next), {signal, onProgress}) :
        changed.length ? await scan(next, columnIndices(next, changed), {signal, onProgress}) : null;
      abort(signal);
      const dataset = registry.commitMetadata(next);
      cached = null;
      return {dataset, validation};
    }
  });
}

function proposed(registry, dataset, id, change) {
  checkFields(change, ['type', 'roles', 'levels', 'validationPolicy']);
  if (!Object.keys(change).length) {
    fail('INVALID_VALIDATION_REQUEST', 'Supply a supported column change');
  }
  return registry.prepareMetadata(dataset.id, dataset.version, {columns: [{...change, id}]});
}
