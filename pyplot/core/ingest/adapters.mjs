// Fixed adapter allowlist for the ingestion child. Formats come from the
// validated request; no module URL, script or adapter is ever caller-supplied.
import {DataError} from '../dataset.mjs';
import * as xlsx from './xlsx-adapter.mjs';
import * as delimited from './delimited-adapter.mjs';
import * as json from './json-adapter.mjs';
const ADAPTERS=Object.freeze({xlsx,xlsm:xlsx,csv:delimited,tsv:delimited,json});
export async function runAdapter(format,operation,blob,options,hooks){
 const adapter=Object.hasOwn(ADAPTERS,format)?ADAPTERS[format]:null;
 if(!adapter||!['discover','read'].includes(operation))throw new DataError('UNSUPPORTED_SOURCE','Unsupported source format');
 // Each adapter receives only the option keys it defines.
 const {format:_format,...rest}=options;
 return adapter[operation](blob,adapter===json?rest:options,hooks);
}
