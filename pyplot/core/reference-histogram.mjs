import { DataError } from './data-error.mjs';
import { DEFAULT_LIMITS } from './dataset.mjs';
import { normalizeStatisticalRequest, STATISTICAL_METHODS, STATISTICAL_RESULT_VERSION } from './statistical-computation.mjs';
import { checkFields } from './validation-policy.mjs';

export const REFERENCE_HISTOGRAM = 'reference-histogram';
const exclusionKeys = ['missing','invalid','censored','unresolved','compatibleText'];
const fields = (input, keys) => checkFields(input, keys, 'INVALID_RESULT_CONFIGURATION');
const count = value => Number.isSafeInteger(value) && value >= 0 && value <= DEFAULT_LIMITS.rows;
const version = value => Number.isSafeInteger(value) && value > 0;

function invalid() {
  throw new DataError('INVALID_RESULT_CONFIGURATION', 'The saved reference histogram has inconsistent data or provenance.');
}

export function normalizeHistogramRequest(input) {
  const request = normalizeStatisticalRequest(input);
  if (request.method !== 'histogram') invalid();
  return request;
}

export function normalizeHistogramSnapshot(input, request) {
  fields(input, ['schemaVersion','request','provenance','observations','warnings','result']);
  if (input.schemaVersion !== STATISTICAL_RESULT_VERSION ||
      JSON.stringify(normalizeHistogramRequest(input.request)) !== JSON.stringify(request)) invalid();
  const { provenance, observations, warnings, result } = input;
  fields(provenance, ['profileVersion','validationVersion','seed','selection','unit']);
  fields(provenance.selection, ['start','end']);
  const { start,end } = provenance.selection;
  if (!count(start) || !count(end) || end < start || !version(provenance.profileVersion) ||
      !version(provenance.validationVersion) || provenance.seed !== null ||
      (provenance.unit !== null && (typeof provenance.unit !== 'string' || provenance.unit.length > 4096)) ||
      (request.selection ? start !== request.selection.start || end !== request.selection.end : start !== 0)) invalid();
  fields(observations, ['total','included','excluded']);
  fields(observations.excluded, exclusionKeys);
  const excluded = exclusionKeys.map(key => observations.excluded[key]);
  if (observations.total !== end - start || !count(observations.included) || excluded.some(value => !count(value)) ||
      observations.included + excluded.reduce((sum,value) => sum + value,0) !== observations.total) invalid();
  if (!Array.isArray(warnings) || warnings.length > 16 ||
      Array.from(warnings).some(value => typeof value !== 'string' || !/^[A-Z_]{1,64}$/.test(value)) ||
      new Set(warnings).size !== warnings.length) invalid();

  fields(result, ['histogram']);
  const histogram = result.histogram;
  fields(histogram, ['method','bins','reason']);
  const { method,bins,reason } = histogram;
  if (!Array.isArray(bins) || bins.length > STATISTICAL_METHODS.histogram.maxFixedBins) invalid();
  const expectedMethod = request.options.bins === null ? 'sturges' : 'fixed-count';
  if (!observations.included) {
    if (method !== null || bins.length || reason !== 'NO_ELIGIBLE_OBSERVATIONS') invalid();
  } else if (![expectedMethod,'constant'].includes(method) || !bins.length || reason !== undefined ||
      (method === 'constant' && bins.length !== 1) ||
      (method === 'fixed-count' && bins.length > request.options.bins)) invalid();

  let observationsInBins = 0;
  for (const [index,bin] of bins.entries()) {
    fields(bin, ['lower','upper','count']);
    if (!Number.isFinite(bin.lower) || !Number.isFinite(bin.upper) || !count(bin.count) ||
        (method === 'constant' ? bin.lower !== bin.upper : bin.lower >= bin.upper) ||
        (index > 0 && bins[index-1].upper !== bin.lower)) invalid();
    observationsInBins += bin.count;
  }
  if (observationsInBins !== observations.included) invalid();
  return structuredClone({ schemaVersion:input.schemaVersion,request,provenance,observations,warnings,result });
}

export function validateHistogramSource(request, snapshot, registry) {
  const { datasetId,version:revision,datasetSchemaVersion,columnId } = request.source;
  const dataset = registry.get(datasetId,revision);
  const column = dataset.columns.find(candidate => candidate.id === columnId);
  if (dataset.schemaVersion !== datasetSchemaVersion || !column || !['number','integer'].includes(column.type) ||
      column.roles.some(role => ['identifier','nominal','ordinal'].includes(role)) ||
      snapshot.provenance.unit !== (column.unit ?? null) ||
      snapshot.provenance.selection.end > dataset.rowCount ||
      (!request.selection && snapshot.provenance.selection.end !== dataset.rowCount)) invalid();
}
