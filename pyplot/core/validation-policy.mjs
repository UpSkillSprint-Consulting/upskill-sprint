import {DataError} from './data-error.mjs';

export const VALIDATION_VERSION = 1;
export const NUMERIC_LOCALES = Object.freeze(['strict', 'en', 'eu', 'space']);
export const DATE_FORMATS = Object.freeze(['iso', 'dmy', 'mdy']);
const TOKEN_LIMIT = 32;
const LENGTH_LIMIT = 128;
const policyKeys = ['missingTokens', 'nonDetectTokens', 'ignoreCase', 'trimTokens', 'blankIsMissing',
  'whitespaceIsMissing', 'numericLocale', 'dateFormat', 'booleanWords', 'booleanBinary',
  'recognizeCensoring', 'detectionLimit'];

export function invalidPolicy(message) {
  throw new DataError('INVALID_VALIDATION_POLICY', message);
}

export function checkFields(value, allowed, code = 'INVALID_VALIDATION_REQUEST') {
  if (!value || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
      Object.keys(value).some(key => !allowed.includes(key))) {
    throw new DataError(code, 'Unexpected request fields');
  }
}

export function normalizeValidationPolicy(input = {}) {
  checkFields(input, policyKeys, 'INVALID_VALIDATION_POLICY');
  const policy = {
    missingTokens: [], nonDetectTokens: [], ignoreCase: false, trimTokens: false,
    blankIsMissing: true, whitespaceIsMissing: false, numericLocale: 'strict', dateFormat: 'iso',
    booleanWords: false, booleanBinary: false, recognizeCensoring: true, detectionLimit: null,
    ...input
  };
  for (const key of ['ignoreCase', 'trimTokens', 'blankIsMissing', 'whitespaceIsMissing', 'booleanWords',
    'booleanBinary', 'recognizeCensoring']) {
    if (typeof policy[key] !== 'boolean') invalidPolicy('Use a Boolean policy setting');
  }
  if (!NUMERIC_LOCALES.includes(policy.numericLocale) || !DATE_FORMATS.includes(policy.dateFormat)) {
    invalidPolicy('Choose an explicit supported locale and date format');
  }
  if (policy.detectionLimit !== null && (typeof policy.detectionLimit !== 'number' ||
      !Number.isFinite(policy.detectionLimit) ||
      (Number.isInteger(policy.detectionLimit) && !Number.isSafeInteger(policy.detectionLimit)))) {
    invalidPolicy('The detection limit must be a finite, representable number');
  }
  for (const key of ['missingTokens', 'nonDetectTokens']) {
    const tokens = policy[key];
    if (!Array.isArray(tokens) || tokens.length > TOKEN_LIMIT ||
        Array.from(tokens).some(token => typeof token !== 'string' || !token.trim() || token.length > LENGTH_LIMIT)) {
      invalidPolicy('Supply at most 32 nonempty tokens of at most 128 characters per list');
    }
    policy[key] = Object.freeze([...tokens]);
  }
  const missing = new Set(policy.missingTokens.map(token => matchToken(token, policy)));
  const nonDetect = new Set(policy.nonDetectTokens.map(token => matchToken(token, policy)));
  if (missing.size !== policy.missingTokens.length || nonDetect.size !== policy.nonDetectTokens.length ||
      [...nonDetect].some(token => missing.has(token))) {
    invalidPolicy('Missing and non-detect tokens must be distinct under the selected matching rules');
  }
  return Object.freeze(policy);
}

export function matchToken(value, policy) {
  const text = policy.trimTokens ? value.trim() : value;
  return policy.ignoreCase ? text.toLowerCase() : text;
}
