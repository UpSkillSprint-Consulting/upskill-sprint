import {fail,normalizeSelection} from './variable-selection-contract.mjs';

export const MAX_SAVED_ANALYSES = 128;

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// The versioned selection contract owns roles, pin, policies and schema compatibility.
// Drafts are independent of the applied snapshot consumed by the data provider.
export function createAnalysisConfiguration() {
  let confirmed = null;
  return Object.freeze({
    get: () => confirmed,
    draft: () => confirmed ? structuredClone(confirmed) : null,
    commit(selection, schema) {
      if (selection?.analysisId !== schema?.id) fail('UNSUPPORTED_SELECTION_VERSION', 'Choose the registered analysis for this configuration');
      const next = normalizeSelection(selection, schema);
      confirmed = freeze(structuredClone(next));
      return confirmed;
    },
    clear() { confirmed = null; },
  });
}
