import {parseDotDecimal} from './ingest/typing.mjs';
import {DAY_MS, TEMPORAL_TYPES, isTemporalValue, parseIsoDate, parseIsoTime, parseIsoDatetime} from './temporal.mjs';
import {matchToken, normalizeValidationPolicy} from './validation-policy.mjs';

const MAX_LEXEME = 256;
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const grouped = /^\d{1,3}(?:\|\d{3})+$/;
const valid = Object.freeze({state: 'valid'});
const issues = new Map();
export const VALIDATION_REASONS = Object.freeze({
  STORED_NULL: 'The registry stores this observation as null.',
  EMPTY_TEXT: 'The observation is empty text.',
  WHITESPACE: 'The observation contains only whitespace.',
  MISSING_TOKEN: 'This observation matches a configured missing indicator.',
  INVALID_NUMBER: 'Enter a complete numeric token under the selected locale.',
  NONFINITE: 'The observation is not a finite number.',
  OVERFLOW: 'The number is outside the supported finite range.',
  UNDERFLOW: 'The nonzero number is too small to represent.',
  UNSAFE_INTEGER: 'The integer is outside the exact safe integer range.',
  DECIMAL_PRECISION: 'The decimal has more significant digits than can be preserved.',
  INTEGER_REQUIRED: 'An integer is required.',
  NUMERIC_LOCALE: 'Select an explicit numeric locale for this separator.',
  INVALID_DATE: 'Enter a valid calendar date in the selected format.',
  AMBIGUOUS_DATE: 'Select day/month/year or month/day/year for this date.',
  INVALID_TIME: 'Enter a time between 00:00 and 23:59:59.999.',
  INVALID_DATETIME: 'Enter an ISO date and time with an explicit offset.',
  TEMPORAL_ENCODING: 'A numeric temporal value requires the matching stored temporal encoding.',
  TEMPORAL_NOT_NUMERIC: 'A stored temporal scalar requires an explicit transformation before numeric analysis.',
  INVALID_BOOLEAN: 'This value does not match the configured Boolean tokens.',
  EXPECTED_TEXT: 'This type requires a stored text value.',
  INVALID_LEVEL: 'This value does not match a declared category level exactly.',
  INVALID_CENSOR: 'Enter one comparison operator and a finite detection limit.',
  MISSING_LIMIT: 'This non-detect indicator requires a configured detection limit.',
  CENSOR_LIMIT: 'This observation represents a bound on the measurement.',
  LEADING_ZERO: 'The leading zeros may be part of an identifier.',
  UNSUPPORTED_VALUE: 'The value is outside the supported cell representation.'
});

function issue(state, reason) {
  const key = state + ':' + reason;
  if (!issues.has(key)) issues.set(key, Object.freeze({state, reason}));
  return issues.get(key);
}

function plainNumber(token, locale) {
  if (locale === 'strict') return token;
  const [mantissa, exponent, excess] = token.split(/[eE]/);
  if (excess !== undefined || (exponent !== undefined && !/^[+-]?\d+$/.test(exponent))) return null;
  const sign = /^[+-]/.test(mantissa) ? mantissa[0] : '';
  const [whole, fraction, extra] = mantissa.slice(sign.length).split(locale === 'en' ? '.' : ',');
  if (extra !== undefined) return null;
  const group = locale === 'en' ? /,/g : locale === 'eu' ? /\./g : /[ \u00a0\u202f]/g;
  const marked = whole.replace(group, '|');
  if (marked.includes('|') && (whole.includes('|') || !grouped.test(marked))) return null;
  return sign + marked.replaceAll('|', '') + (fraction === undefined ? '' : '.' + fraction) +
    (exponent === undefined ? '' : 'e' + exponent);
}

export function interpretNumber(value, locale = 'strict') {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return issue('invalid', 'NONFINITE');
    return {state: 'valid', interpreted: value};
  }
  if (typeof value !== 'string' || value.length > MAX_LEXEME) return issue('invalid', 'INVALID_NUMBER');
  if (/^[+-]?(?:Infinity|NaN)$/i.test(value)) return issue('invalid', 'NONFINITE');
  if (/\s$/.test(value)) return issue('invalid', 'INVALID_NUMBER');
  if (locale === 'strict' && /[, \u00a0\u202f]/.test(value) &&
      ['en', 'eu', 'space'].some(style => decimal.test(plainNumber(value, style) ?? ''))) {
    return issue('unresolved', 'NUMERIC_LOCALE');
  }
  const plain = plainNumber(value, locale);
  if (plain === null || !decimal.test(plain)) return issue('invalid', 'INVALID_NUMBER');
  const number = Number(plain);
  if (!Number.isFinite(number)) return issue('invalid', 'OVERFLOW');
  if (number === 0 && /[1-9]/.test(plain.split(/[eE]/)[0])) return issue('invalid', 'UNDERFLOW');
  const [mantissa, exponent] = plain.split(/[eE]/);
  const scientificMagnitude = exponent !== undefined && Number(exponent) >= 16 && Math.abs(Number(mantissa)) < 1e15;
  if (Number.isInteger(number) && !Number.isSafeInteger(number) && !scientificMagnitude) {
    return issue('invalid', 'UNSAFE_INTEGER');
  }
  if (!Number.isFinite(parseDotDecimal(plain))) return issue('invalid', 'DECIMAL_PRECISION');
  return {state: 'valid', interpreted: number};
}

function isoDay(text) {
  if (!/^[+-]\d{6}-\d\d-\d\d$/.test(text)) return parseIsoDate(text);
  const date = new Date(text + 'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().split('T')[0] !== text) throw new RangeError();
  return date.getTime() / DAY_MS;
}

function temporal(value, type, storedType, format) {
  if (typeof value === 'number') {
    return storedType === type && isTemporalValue(value, type) ?
      {state: 'valid', interpreted: value} : issue('invalid', 'TEMPORAL_ENCODING');
  }
  if (typeof value !== 'string' || value.length > 64) return issue('invalid', 'UNSUPPORTED_VALUE');
  try {
    if (type === 'date') {
      const regional = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
      if (regional && regional[0] === value) {
        const [, first, second, year] = regional;
        if (format === 'iso') return issue('unresolved', 'AMBIGUOUS_DATE');
        value = format === 'dmy' ? [year, second, first].join('-') : [year, first, second].join('-');
      }
      return {state: 'valid', interpreted: isoDay(value)};
    }
    if (type === 'time') return {state: 'valid', interpreted: parseIsoTime(value)};
    if (type === 'datetime') {
      const extended = /^([+-]\d{6}-\d\d-\d\d)(T.+)$/.exec(value);
      if (!extended) return {state: 'valid', interpreted: parseIsoDatetime(value)};
      const offset = parseIsoDatetime('2000-01-01' + extended[2]) - parseIsoDate('2000-01-01') * DAY_MS;
      const millis = isoDay(extended[1]) * DAY_MS + offset;
      if (!isTemporalValue(millis, type)) throw new RangeError();
      return {state: 'valid', interpreted: millis};
    }
  } catch {
    return issue('invalid', {date: 'INVALID_DATE', time: 'INVALID_TIME', datetime: 'INVALID_DATETIME'}[type]);
  }
  return issue('invalid', 'TEMPORAL_ENCODING');
}

function bound(kind, inclusive, limit, source) {
  return {state: 'censored', reason: 'CENSOR_LIMIT', censoring: kind === 'left' ?
    {kind, upperBound: limit, upperInclusive: inclusive, source} :
    {kind, lowerBound: limit, lowerInclusive: inclusive, source}};
}

function censor(value, policy, numeric) {
  const match = /^(<=|>=|[<>≤≥])[ \t]*(.*)$/.exec(value);
  if (match && match[0] === value && match[2] && !/\s$/.test(value)) {
    const limit = interpretNumber(match[2], policy.numericLocale);
    if (limit.state === 'unresolved') return limit;
    if (limit.state === 'valid') {
      const operator = match[1];
      const kind = operator[0] === '<' || operator === '≤' ? 'left' : 'right';
      return bound(kind, operator.length === 2 || operator === '≤' || operator === '≥', limit.interpreted, 'explicit-operator');
    }
  }
  return numeric ? issue('invalid', 'INVALID_CENSOR') : null;
}

export function createObservationValidator(column, policy = normalizeValidationPolicy(), storedType = column.type) {
  const {type, levels} = column;
  const missing = new Set(policy.missingTokens.map(token => matchToken(token, policy)));
  const nonDetect = new Set(policy.nonDetectTokens.map(token => matchToken(token, policy)));
  const allowed = levels === undefined ? null : new Set(levels);
  const numeric = type === 'number' || type === 'integer';
  const temporalType = TEMPORAL_TYPES.includes(type);
  const storedNull = issue('missing', 'STORED_NULL');
  return function validate(value) {
    if (value === null) return storedNull;
    const text = typeof value === 'string';
    if (!text && typeof value !== 'number' && typeof value !== 'boolean') return issue('invalid', 'UNSUPPORTED_VALUE');
    if (typeof value === 'number' && !Number.isFinite(value)) return issue('invalid', 'NONFINITE');
    if (text && value === '' && policy.blankIsMissing) return issue('missing', 'EMPTY_TEXT');
    if (text && value !== '' && policy.whitespaceIsMissing && !value.trim()) return issue('missing', 'WHITESPACE');
    if ((missing.size || nonDetect.size) && (!text || value.length <= 4096)) {
      const token = matchToken(Object.is(value, -0) ? '-0' : String(value), policy);
      if (missing.has(token)) return issue('missing', 'MISSING_TOKEN');
      if (nonDetect.has(token)) return policy.detectionLimit === null ? issue('unresolved', 'MISSING_LIMIT') :
        bound('left', false, policy.detectionLimit, 'configured-indicator');
    }
    if (text && policy.recognizeCensoring && !allowed && value.length <= MAX_LEXEME && /^[<>≤≥]/.test(value)) {
      const result = censor(value, policy, numeric);
      if (result) return result;
    }
    if (allowed && !allowed.has(value)) return issue('invalid', 'INVALID_LEVEL');
    if (numeric) {
      if (typeof value === 'number' && TEMPORAL_TYPES.includes(storedType)) return issue('invalid', 'TEMPORAL_NOT_NUMERIC');
      if (text && value.length <= MAX_LEXEME && /^[+-]?0\d/.test(value) && decimal.test(value) && !/\s$/.test(value)) {
        return issue('unresolved', 'LEADING_ZERO');
      }
      const parsed = interpretNumber(value, policy.numericLocale);
      if (parsed.state !== 'valid' || type !== 'integer') return parsed;
      if (!Number.isInteger(parsed.interpreted)) return issue('invalid', 'INTEGER_REQUIRED');
      return Number.isSafeInteger(parsed.interpreted) ? parsed : issue('invalid', 'UNSAFE_INTEGER');
    }
    if (temporalType) return temporal(value, type, storedType, policy.dateFormat);
    if (type === 'text') return text ? valid : issue('invalid', 'EXPECTED_TEXT');
    if (type === 'boolean') {
      if (typeof value === 'boolean') return {state: 'valid', interpreted: value};
      const token = text && value.length <= 5 ? value.toLowerCase() : value;
      if (token === 'true' || policy.booleanWords && token === 'yes' || policy.booleanBinary && (token === 1 || token === '1')) {
        return {state: 'valid', interpreted: true};
      }
      if (token === 'false' || policy.booleanWords && token === 'no' || policy.booleanBinary && (token === 0 || token === '0')) {
        return {state: 'valid', interpreted: false};
      }
      return issue('invalid', 'INVALID_BOOLEAN');
    }
    return valid;
  };
}

export function createInference(column, policy = normalizeValidationPolicy()) {
  const presence = createObservationValidator({type: 'unknown'}, policy);
  const numeric = createObservationValidator({type: 'number'}, policy);
  const boolean = createObservationValidator({type: 'boolean'}, {...policy, booleanBinary: false});
  const counts = {integer: 0, number: 0, boolean: 0, date: 0, time: 0, datetime: 0, duration: 0, text: 0};
  let examined = 0, missing = 0, censored = 0, ambiguous = 0, leading = 0, observedText = 0, longLabels = 0;
  const distinctText = new Set();
  function observe(value, sourceType) {
    examined++;
    if (sourceType && TEMPORAL_TYPES.includes(sourceType)) {
      counts[sourceType]++;
      return;
    }
    const state = presence(value).state;
    if (state === 'missing') { missing++; return; }
    if (state === 'censored') { censored++; return; }
    if (state === 'unresolved') { ambiguous++; return; }
    if (typeof value === 'string') {
      const candidate = numeric(value);
      if (candidate.state === 'unresolved') {
        ambiguous++;
        if (candidate.reason === 'LEADING_ZERO') { leading++; counts.text++; }
        return;
      }
      if (candidate.state === 'valid') {
        counts[Number.isInteger(candidate.interpreted) ? 'integer' : 'number']++;
        return;
      }
      const kind = /^\d{2}:/.test(value) ? 'time' : value.includes('T', 10) ? 'datetime' :
        /^\d{4}-|^[+-]\d{6}-|^\d{2}\//.test(value) ? 'date' : null;
      if (kind) {
        const result = temporal(value, kind, column.type, policy.dateFormat);
        if (result.state === 'valid') { counts[kind]++; return; }
        if (result.state === 'unresolved') { ambiguous++; return; }
      }
      if (boolean(value).state === 'valid') { counts.boolean++; return; }
      counts.text++;
      observedText++;
      if (value.length <= MAX_LEXEME && distinctText.size < 33) distinctText.add(value);
      if (value.length > MAX_LEXEME) longLabels++;
      return;
    }
    if (typeof value === 'boolean') { counts.boolean++; return; }
    if (TEMPORAL_TYPES.includes(column.type) && isTemporalValue(value, column.type)) {
      counts[column.type]++;
      return;
    }
    if (numeric(value).state === 'valid') counts[Number.isSafeInteger(value) ? 'integer' : 'number']++;
    else ambiguous++;
  }
  function finish(total) {
    const eligible = examined - missing - censored;
    const groups = {...counts, number: counts.integer + counts.number};
    const candidates = Object.entries(groups).filter(([, count]) => count > 0)
      .sort(([a, x], [b, y]) => y - x || (a === 'integer' ? -1 : b === 'integer' ? 1 : a < b ? -1 : 1))
      .map(([type, compatible]) => ({type, compatible}));
    let type = candidates[0]?.type ?? (censored ? 'number' : 'unknown');
    const compatible = candidates[0]?.compatible ?? 0;
    if (compatible < eligible && candidates.length && !(type === 'text' && counts.text === eligible)) type = 'mixed';
    const suggestions = [];
    if (leading) suggestions.push('identifier');
    if (observedText > 1 && distinctText.size && distinctText.size < Math.min(33, observedText)) suggestions.push('categorical');
    const observedLevels = [...distinctText].slice(0,4).map(label => ({label:label.slice(0,48), truncated:label.length>48}));
    return {type, total, examined, eligible, missing, censored, ambiguous, compatible,
      incompatible: eligible - compatible, sampled: examined !== total, allMissing: total > 0 && examined === total && missing === total,
      candidates, suggestions, observedLevels, moreObservedLevels: distinctText.size>4||longLabels>0};
  }
  return {observe, finish};
}
