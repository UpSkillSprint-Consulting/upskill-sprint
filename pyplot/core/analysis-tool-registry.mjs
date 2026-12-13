import {DataError} from './data-error.mjs';

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// An independent tool can reuse a registered selection contract. This
// descriptor only grants configuration compatibility. Execution and rendering
// remain subject to their own registry and capability checks.
export function createAnalysisToolRegistry(builtIns, extensions = []) {
  const schemas = new Map(builtIns);
  for (const {id, label, description, selectionContract} of extensions) {
    const base = schemas.get(selectionContract?.id);
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || schemas.has(id) ||
        typeof label !== 'string' || !label.trim() || label.length > 120 ||
        typeof description !== 'string' || !description.trim() || description.length > 600 ||
        !base || base.version !== selectionContract.version || !Object.hasOwn(selectionContract, 'version')) {
      throw new DataError('INVALID_ANALYSIS_TOOL', 'Choose a unique tool ID and a supported selection contract version.');
    }
    schemas.set(id, freeze(structuredClone({...base, id, label, description, help:description})));
  }
  const summaries = Object.freeze([...schemas.values()].map(({id, version, label, description}) =>
    Object.freeze({id, version, label, description})));
  return Object.freeze({list: () => summaries, get: id => schemas.get(id) ?? null});
}
