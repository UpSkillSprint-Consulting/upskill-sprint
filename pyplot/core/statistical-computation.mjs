import { DataError } from './data-error.mjs';
import { DEFAULT_LIMITS } from './dataset.mjs';
import { createStatisticalProfiling } from './statistical-profiling.mjs';
import { checkFields, VALIDATION_VERSION } from './validation-policy.mjs';

export const STATISTICAL_REQUEST_VERSION = 1;
export const STATISTICAL_RESULT_VERSION = 1;

const eligibility = 'valid-stored-finite-numbers';
const summaryMetrics = Object.freeze([
  'min', 'max', 'sum', 'mean', 'populationVariance', 'sampleVariance',
  'populationStdDev', 'sampleStdDev',
]);
const referenceTolerance = Object.freeze({
  relative: 2e-12,
  absolute: 8 * Number.MIN_VALUE,
});

export const STATISTICAL_METHODS = Object.freeze({
  summary: Object.freeze({
    version: 1,
    measurement: 'numeric-column',
    sampleDenominator: 'n-1',
    populationDenominator: 'n',
    metrics: summaryMetrics,
    referenceTolerance,
  }),
  histogram: Object.freeze({
    version: 1,
    measurement: 'numeric-column',
    defaultBins: 'sturges',
    maxFixedBins: 80,
    interval: 'left-closed-right-open-except-last',
    constantPolicy: 'one-bin',
    referenceTolerance,
  }),
});

function invalidRequest(message) {
  throw new DataError('INVALID_STATISTICAL_REQUEST', message);
}

function validId(id) {
  return typeof id === 'string' && id.length <= 4096 && Boolean(id.trim());
}

function whole(value, minimum) {
  return Number.isSafeInteger(value) && value >= minimum;
}

export function normalizeStatisticalRequest(input) {
  checkFields(input, ['schemaVersion', 'method', 'methodVersion', 'source', 'selection', 'eligibility', 'options'],
    'INVALID_STATISTICAL_REQUEST');
  if (input.schemaVersion !== STATISTICAL_REQUEST_VERSION) {
    invalidRequest('Choose a supported statistical request schema version.');
  }
  const { method, methodVersion, source } = input;
  if (typeof method !== 'string' || !Object.hasOwn(STATISTICAL_METHODS, method) ||
      methodVersion !== STATISTICAL_METHODS[method].version) {
    invalidRequest('Choose a supported statistical method and version.');
  }
  checkFields(source, ['datasetId', 'version', 'datasetSchemaVersion', 'columnId'], 'INVALID_STATISTICAL_REQUEST');
  if (!validId(source.datasetId) || !validId(source.columnId) ||
      !whole(source.version, 1) || !whole(source.datasetSchemaVersion, 1)) {
    invalidRequest('Choose an exact dataset revision, schema version and measurement column.');
  }
  if (input.eligibility !== undefined && input.eligibility !== eligibility) {
    invalidRequest('Choose the supported policy for eligible numeric observations.');
  }

  let selection = null;
  if (input.selection !== undefined && input.selection !== null) {
    checkFields(input.selection, ['start', 'end'], 'INVALID_STATISTICAL_REQUEST');
    const { start, end } = input.selection;
    if (!whole(start, 0) || !whole(end, start)) {
      invalidRequest('Choose a zero-based source range with an exclusive end.');
    }
    selection = { start, end };
  }

  const options = input.options === undefined ? {} : input.options;
  checkFields(options, method === 'histogram' ? ['bins'] : [], 'INVALID_STATISTICAL_REQUEST');
  const bins = options.bins === undefined ? null : options.bins;
  if (bins !== null && (!whole(bins, 1) || bins > STATISTICAL_METHODS.histogram.maxFixedBins)) {
    invalidRequest('Choose between 1 and 80 histogram bins or use automatic bins.');
  }

  return {
    schemaVersion: STATISTICAL_REQUEST_VERSION,
    method,
    methodVersion,
    source: {
      datasetId: source.datasetId,
      version: source.version,
      datasetSchemaVersion: source.datasetSchemaVersion,
      columnId: source.columnId,
    },
    selection,
    eligibility,
    options: method === 'histogram' ? { bins } : {},
  };
}

// The worker adapts the existing profiling implementation without retaining
// another cache of statistical results.
export function createStatisticalComputation(registry) {
  return async function compute(input, { signal, onProgress } = {}) {
    if (signal?.aborted) throw new DataError('ABORTED', 'Statistical computation cancelled.');
    const request = normalizeStatisticalRequest(input);
    const { source, method, selection, options } = request;
    const { rowCount } = registry.get(source.datasetId, source.version);
    if (selection && selection.end > rowCount) {
      throw new DataError('INVALID_PROFILE_REQUEST', 'Selection must be a valid source-row interval');
    }
    const selectedRows = selection ? selection.end - selection.start : rowCount;
    if (selectedRows > DEFAULT_LIMITS.rows) {
      throw new DataError('STATISTICAL_RESOURCE_LIMIT', 'Reduce the number of selected source rows.');
    }
    const profileRequest = {
      datasetId: source.datasetId,
      version: source.version,
      schemaVersion: source.datasetSchemaVersion,
      validationVersion: VALIDATION_VERSION,
      kind: 'column',
      columnIds: [source.columnId],
      detail: method === 'summary' ? 'summary' : 'distribution',
      percentiles: [],
      bins: options.bins,
      selection: selection ?? undefined,
    };
    const profile = await createStatisticalProfiling(registry).run(profileRequest, { signal, onProgress })
      .catch(error => {
        if (error instanceof RangeError) {
          throw new DataError('STATISTICAL_RESOURCE_LIMIT', 'The computation exceeded available workspace memory.');
        }
        throw error;
      });
    const [column] = profile.columns;
    if (column.format !== 'numeric') {
      throw new DataError('INVALID_STATISTICAL_MEASUREMENT', 'Choose a stored numeric measurement column.');
    }

    const result = method === 'summary'
      ? { metrics: Object.fromEntries(summaryMetrics.map(key => [key, column.profile.metrics[key]])) }
      : { histogram: column.profile.histogram ?? { method: null, bins: [], reason: 'NO_ELIGIBLE_OBSERVATIONS' } };
    return structuredClone({
      schemaVersion: STATISTICAL_RESULT_VERSION,
      request,
      provenance: {
        profileVersion: profile.algorithmVersion,
        validationVersion: profile.validationVersion,
        seed: null,
        selection: profile.selection,
        unit: column.unit ?? null,
      },
      observations: {
        total: column.total,
        included: column.eligible,
        excluded: {
          missing: column.counts.missing,
          invalid: column.counts.invalid,
          censored: column.counts.censored,
          unresolved: column.counts.unresolved,
          compatibleText: column.compatibleText,
        },
      },
      warnings: column.warnings,
      result,
    });
  };
}
