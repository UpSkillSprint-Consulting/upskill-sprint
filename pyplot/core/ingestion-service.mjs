// Workspace-worker orchestration of source discovery, full validation and
// import. Runs inside the authorized workspace worker (registry owner). The
// UI never receives full rows, and staged data is registered atomically only
// after independent stage validation and a final authorization check.
import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
import {storeFromChunks} from './column-store.mjs';
import {normalizeSource,normalizeLocation,columnLetters} from './source-location.mjs';
import {planConfigurationMapping,bindConfigurationColumnIds} from './configuration-mapping.mjs';
import {normalizeReshape} from './ingest/reshape.mjs';
import {DELIMITERS,INGESTION_CEILINGS,TEXT_ENCODINGS} from './ingestion-policy.mjs';

const fail=(code,message)=>{throw new DataError(code,message);};
const yieldTask=()=>new Promise(r=>setTimeout(r,0));
const checkAbort=signal=>{if(signal?.aborted)fail('ABORTED','Import cancelled before registration');};
const FORMATS=Object.freeze({excel:['xlsx','xlsm'],csv:['csv'],tsv:['tsv'],json:['json'],clipboard:['tsv','csv'],manual:['json']});
// Adapter options accepted from the UI. Anything else is rejected, not ignored.
const OPTION_KEYS=Object.freeze(['location','hasHeaders','delimiter','encoding','raggedRows','trimWhitespace','path','nested']);
function adapterOptions(v,source,location){
 if(v===undefined)v={};
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!OPTION_KEYS.includes(k)||k==='location'))fail('INVALID_INGESTION_REQUEST','Unsupported import option');
 const out={hasHeaders:v.hasHeaders!==false};
 if(v.delimiter!==undefined){if(!DELIMITERS.includes(v.delimiter))fail('INVALID_INGESTION_REQUEST','Invalid delimiter');out.delimiter=v.delimiter;}
 if(v.encoding!==undefined){if(!TEXT_ENCODINGS.includes(v.encoding))fail('INVALID_INGESTION_REQUEST','Invalid encoding');out.encoding=v.encoding;}
 if(v.raggedRows!==undefined){if(!['error','pad'].includes(v.raggedRows))fail('INVALID_INGESTION_REQUEST','Invalid ragged-row policy');out.raggedRows=v.raggedRows;}
 if(v.trimWhitespace!==undefined){if(typeof v.trimWhitespace!=='boolean')fail('INVALID_INGESTION_REQUEST','Invalid trim option');out.trimWhitespace=v.trimWhitespace;}
 if(v.path!==undefined){if(typeof v.path!=='string'||v.path.length>512||v.path&&!v.path.startsWith('/'))fail('INVALID_INGESTION_REQUEST','Invalid JSON path');out.path=v.path;}
 if(v.nested!==undefined){if(!['reject','json-text'].includes(v.nested))fail('INVALID_INGESTION_REQUEST','Invalid nested-value policy');out.nested=v.nested;}
 if(location)out.location=location;
 return out;
}
// Text sources (clipboard, manual) are created by the UI as Blobs; file sources
// carry a content fingerprint established by discovery in this worker.
function sourceOf(args,{requireFingerprint,sourcePolicy}){
 if(!args||typeof args!=='object'||!(args.blob instanceof Blob))fail('INVALID_INGESTION_REQUEST','A source Blob is required');
 const maxBytes=sourcePolicy?.maxSourceBytes??INGESTION_CEILINGS.maxSourceBytes;
 if(args.blob.size<1||args.blob.size>maxBytes)fail('DATASET_LIMIT',`Source exceeds the ${maxBytes/1048576} MiB limit or is empty`);
 const kind=args.source?.kind;
 if(sourcePolicy&&!sourcePolicy.kinds.includes(kind))fail('UNSUPPORTED_SOURCE','Choose a CSV, TSV, Excel, or JSON file in this preview');
 if(!Object.hasOwn(FORMATS,kind))fail('INVALID_INGESTION_REQUEST','Unsupported source kind');
 const format=args.format;
 if(!FORMATS[kind].includes(format))fail('INVALID_INGESTION_REQUEST','Unsupported source format');
 let source=null;
 if(['excel','csv','tsv','json'].includes(kind)&&requireFingerprint)source=normalizeSource(args.source);
 return {kind,format,source,blob:args.blob};
}
// The wizard holds normalized configurations; mapping re-validates the draft
// form against the pinned preview, so derived fields are removed first.
function draftOf(config){
 if(!config||typeof config!=='object'||Array.isArray(config)||!Array.isArray(config.columns))fail('INVALID_CONFIGURATION','A dataset configuration is required');
 const {columnTypes:_t,...rest}=config;
 return {...rest,columns:config.columns.map(c=>{if(!c||typeof c!=='object')fail('INVALID_CONFIGURATION','Invalid configuration column');const {originalHeader:_h,sourceIndex:_i,...col}=c;return col;})};
}
function filenameOf(v){
 if(v===undefined)return undefined;
 if(typeof v!=='string')fail('INVALID_INGESTION_REQUEST','Invalid file name');
 // Base name only; never a path. Control characters removed, length bounded.
 const name=v.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,255);
 return name||undefined;
}
export function createIngestionService({prepare,dispatch,isCurrent,importsEnabled=false,sourcePolicy,beforeImportCommit}){
 if(typeof prepare!=='function'||typeof dispatch!=='function'||typeof isCurrent!=='function')fail('INVALID_INGESTION_PROTOCOL','Invalid ingestion service');
 const enabled=()=>{if(importsEnabled!==true)fail('IMPORTS_DISABLED','File imports are not enabled for this workspace');};
 // Progress model (V-11): source operations report on a fixed scale of
 // 3 x source size: [0,size) hashing, [size,2size) reading and parsing source
 // bytes, [2size,3size] registration (imports only; other operations finish
 // there). After the last byte, `activity(phase)` signals validated work
 // without inventing a percentage (V-10).
 const phases=(size,progress,activity)=>({
  onVerifyProgress:b=>progress?.(Math.min(size,b)),
  onProgress:n=>progress?.(size+Math.min(size,n)),
  onActivity:p=>activity?.(p)
 });
 async function discoverSource(args,signal,progress,activity){
  enabled();
  const s=sourceOf(args,{requireFingerprint:false,sourcePolicy}),size=s.blob.size;
  // An explicit Excel location (e.g. a typed range) gets a bounded preview of
  // that location only; the transport verifies the caller's fingerprint.
  let location=null,source=null;
  if(args.location!==undefined){
   if(s.kind!=='excel')fail('INVALID_INGESTION_REQUEST','Only Excel sources accept a location preview');
   source=normalizeSource(args.source);
   location=normalizeLocation(args.location,source);
  }
  // ARC-10: the source is hashed once, by the transport, which establishes
  // (or, for a known source, verifies) the fingerprint before the child runs.
  let fingerprint=null;
  const expected=source?{size:source.fingerprint.size,sha256:source.fingerprint.sha256}:{size,sha256:null};
  const discovery=await prepare({blob:s.blob,expected,width:1,signal,onVerified:f=>{fingerprint=f;},...phases(size,progress,activity),
   request:{mode:location?'preview':'discover',format:s.format,options:adapterOptions(args.options,s.kind,location)}});
  if(!fingerprint)fail('INVALID_INGESTION_PROTOCOL','Source fingerprint unavailable');
  return {fingerprint:{size:fingerprint.size,sha256:fingerprint.sha256},discovery};
 }
 function importSpec(args,s){
  const plan=planConfigurationMapping(draftOf(args.configuration),args.preview);
  const cols=plan.configuration.columns;
  if(cols.length>DEFAULT_LIMITS.columns)fail('DATASET_LIMIT','Too many columns');
  const columns=cols.map(c=>{const o={name:c.name,type:c.type};if(c.missingTokens?.length)o.missingTokens=[...c.missingTokens];if(c.temporal)o.temporal={...c.temporal};return o;});
  const headers=cols.map(c=>plan.configuration.hasHeaders&&typeof c.originalHeader==='string'?c.originalHeader:null);
  const parser={};if(plan.configuration.parser?.decimalSeparator)parser.decimalSeparator=plan.configuration.parser.decimalSeparator;
  let location=null;
  if(s.kind==='excel'){if(!s.source)fail('INVALID_INGESTION_REQUEST','Excel imports require a fingerprinted source');location=normalizeLocation(args.location,s.source);}
  const options=adapterOptions({...args.options,hasHeaders:plan.configuration.hasHeaders},s.kind,location);
  // Delimiter and encoding are fixed when the source is read (Location step).
  // A different choice in Configure would not match the preview: reject it
  // explicitly instead of silently ignoring it (ARC-13).
  const delimited=['csv','tsv'].includes(s.format);
  for(const k of ['delimiter','encoding']){
   const chosen=plan.configuration.parser?.[k];
   if(chosen===undefined)continue;
   if(!delimited)fail('INVALID_CONFIGURATION','The '+k+' option applies only to delimited text');
   if(options[k]!==undefined&&options[k]!==chosen)fail('INVALID_CONFIGURATION','The '+k+' differs from the one used to read the source; read the source again with the new '+k);
   options[k]=chosen;
  }
  // Whitespace trimming happens in the delimited adapter (unquoted fields only).
  if(plan.configuration.parser?.trimWhitespace!==undefined){if(!delimited)fail('INVALID_CONFIGURATION','Whitespace trimming applies only to delimited text');options.trimWhitespace=plan.configuration.parser.trimWhitespace;}
  const layout=args.reshape===undefined?undefined:normalizeReshape(args.reshape);
  if(!layout)return {plan,location,request:{format:s.format,options,import:{columns,headers,parser}}};
  if((layout.headers!=='none')!==plan.configuration.hasHeaders)fail('INVALID_INGESTION_REQUEST','Column name settings do not match');
  // The layout step takes the names from the first imported row, so the reader returns that row as data.
  options.hasHeaders=layout.headers==='source';
  if(!delimited)return {plan,location,request:{format:s.format,options,import:{columns,headers,parser,reshape:layout}}};
  options.skipRows=layout.firstRow-1;
  return {plan,location,request:{format:s.format,options,import:{columns,headers,parser,reshape:{...layout,firstRow:1}}}};
 }
 function expectedOf(s,args){
  if(s.source)return {size:s.source.fingerprint.size,sha256:s.source.fingerprint.sha256};
  // Clipboard/manual text is produced in this session; its digest is still
  // computed here, in the worker, and bound for the remainder of the task.
  return null;
 }
 async function validateSource(args,signal,progress,activity){
  enabled();
  const s=sourceOf(args,{requireFingerprint:true,sourcePolicy}),spec=importSpec(args,s);
  const expected=expectedOf(s,args)??{size:s.blob.size,sha256:null};
  return prepare({blob:s.blob,expected,width:1,signal,request:{...spec.request,mode:'validate'},...phases(s.blob.size,progress,activity)});
 }
 async function importSource(args,signal,progress,activity){
  enabled();
  const s=sourceOf(args,{requireFingerprint:true,sourcePolicy}),spec=importSpec(args,s);
  const key=args.registrationKey;
  if(typeof key!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(key))fail('INVALID_REGISTRATION_KEY','A stable registration key is required');
  // Retries re-parse and go through the registration ledger, which returns the
  // committed dataset for identical data and rejects different data for the key.
  const expected=expectedOf(s,args)??{size:s.blob.size,sha256:null};
  const total=s.blob.size;
  let staged=await prepare({blob:s.blob,expected,width:spec.plan.columns.length,signal,request:{...spec.request,mode:'import'},...phases(total,progress,activity)});
  if(!isCurrent())fail('ABORTED','Workspace changed before registration');
  // An empty stage is never registered (SEC-11).
  if(!Number.isSafeInteger(staged.rows)||staged.rows<1)fail('INVALID_SOURCE_DATA','The selected data contains no rows');
  const width=spec.plan.columns.length;
  // PERF-04: staged columnar chunks become the registry's column store
  // directly; no row representation is built. Chunks are released as they are
  // copied. Only task-scoped dictionaries are produced by the adapters.
  if((staged.dictionaryScope??'task')!=='task')fail('INVALID_INGESTION_PROTOCOL','Unexpected dictionary scope');
  const chunks=[...staged.chunks],encodings=chunks.length?chunks[0].columns.map(c=>c?.kind):[];
  if(encodings.length!==width)fail('INVALID_INGESTION_PROTOCOL','Staged data does not match the configuration');
  const stagedRows=staged.rows,stagedBytes=staged.bytes;staged=null;
  const columnar=await storeFromChunks(chunks,encodings,{signal,yieldTask,checkAbort,onProgress:(done,n)=>progress?.(2*total+Math.floor(total*done/(2*n)))});
  if(columnar.rowCount!==stagedRows)fail('INVALID_INGESTION_PROTOCOL','Staged row count mismatch');
  const source={kind:s.kind};
  const filename=filenameOf(args.filename);if(filename&&['excel','csv','tsv','json'].includes(s.kind))source.filename=filename;
  if(spec.location?.sheet)source.sheet=spec.location.sheet.name;
  if(spec.location?.table)source.table=spec.location.table.name;
  if(spec.location?.address){const a=spec.location.address;source.range=columnLetters(a.firstColumn)+a.firstRow+':'+columnLetters(a.lastColumn)+a.lastRow;}
  if(spec.request.options.delimiter)source.delimiter=spec.request.options.delimiter;
  if(spec.request.options.encoding)source.encoding=spec.request.options.encoding;
  const input={name:spec.plan.name,source,columns:spec.plan.columns.map(c=>({...c})),columnar,
   ...(spec.request.import.parser.decimalSeparator===','?{validationPolicy:{numericLocale:'eu'}}:{})};
  if(!isCurrent()||signal?.aborted)fail('ABORTED','Import cancelled before registration');
  const dataset=await dispatch('register',{input,registrationKey:key},signal,
   (done,n)=>progress?.(2*total+Math.floor(total*(n+done)/(2*n))),beforeImportCommit);
  progress?.(3*total);
  try{bindConfigurationColumnIds(spec.plan,dataset.columns);}
  catch(e){dispatch('rollbackRegistration',{registrationKey:key,id:dataset.id});throw e;}
  return {dataset,rows:stagedRows,bytes:stagedBytes};
 }
 return Object.freeze({discoverSource,validateSource,importSource});
}
