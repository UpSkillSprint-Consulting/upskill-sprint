// Workspace-worker orchestration of source discovery, full validation and
// import. Runs inside the authorized workspace worker (registry owner). The
// UI never receives full rows, and staged data is registered atomically only
// after independent stage validation and a final authorization check.
import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
import {normalizeSource,normalizeLocation} from './source-location.mjs';
import {planConfigurationMapping,bindConfigurationColumnIds} from './configuration-mapping.mjs';
import {fingerprintBlob} from './source-verification.mjs';
import {INGESTION_CEILINGS} from './ingestion-policy.mjs';

const fail=(code,message)=>{throw new DataError(code,message);};
const FORMATS=Object.freeze({excel:['xlsx','xlsm'],csv:['csv'],tsv:['tsv'],json:['json'],clipboard:['tsv','csv'],manual:['json']});
// Adapter options accepted from the UI. Anything else is rejected, not ignored.
const OPTION_KEYS=Object.freeze(['location','hasHeaders','delimiter','encoding','raggedRows','trimWhitespace','path','nested']);
function adapterOptions(v,source,location){
 if(v===undefined)v={};
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!OPTION_KEYS.includes(k)||k==='location'))fail('INVALID_INGESTION_REQUEST','Unsupported import option');
 const out={hasHeaders:v.hasHeaders!==false};
 if(v.delimiter!==undefined){if(![',',';','\t','|'].includes(v.delimiter))fail('INVALID_INGESTION_REQUEST','Invalid delimiter');out.delimiter=v.delimiter;}
 if(v.encoding!==undefined){if(!['utf-8','utf-16le','utf-16be','windows-1252'].includes(v.encoding))fail('INVALID_INGESTION_REQUEST','Invalid encoding');out.encoding=v.encoding;}
 if(v.raggedRows!==undefined){if(!['error','pad'].includes(v.raggedRows))fail('INVALID_INGESTION_REQUEST','Invalid ragged-row policy');out.raggedRows=v.raggedRows;}
 if(v.trimWhitespace!==undefined){if(typeof v.trimWhitespace!=='boolean')fail('INVALID_INGESTION_REQUEST','Invalid trim option');out.trimWhitespace=v.trimWhitespace;}
 if(v.path!==undefined){if(typeof v.path!=='string'||v.path.length>512||v.path&&!v.path.startsWith('/'))fail('INVALID_INGESTION_REQUEST','Invalid JSON path');out.path=v.path;}
 if(v.nested!==undefined){if(!['reject','json-text'].includes(v.nested))fail('INVALID_INGESTION_REQUEST','Invalid nested-value policy');out.nested=v.nested;}
 if(location)out.location=location;
 return out;
}
// Text sources (clipboard, manual) are created by the UI as Blobs; file sources
// carry a content fingerprint established by discovery in this worker.
function sourceOf(args,{requireFingerprint}){
 if(!args||typeof args!=='object'||!(args.blob instanceof Blob))fail('INVALID_INGESTION_REQUEST','A source Blob is required');
 if(args.blob.size<1||args.blob.size>INGESTION_CEILINGS.maxSourceBytes)fail('DATASET_LIMIT','Source exceeds the 50 MiB limit or is empty');
 const kind=args.source?.kind;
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
// Registry input rows decoded lazily from the staged columnar chunks (ARC-01):
// the registry builds its own frozen rows one at a time, so no complete
// intermediate row-array copy of the dataset exists. Task-scoped dictionaries
// accumulate across chunks (see validateBatch).
function lazyRows(chunks,width,scope='task'){
 const starts=[],lists=Array.from({length:width},()=>[]),dicts=[];let n=0;
 for(const chunk of chunks){
  starts.push(n);n+=chunk.rowCount;
  dicts.push(chunk.columns.map((c,j)=>{if(!c.dictionary)return null;if(scope!=='task')return c.dictionary;for(const v of c.dictionary)lists[j].push(v);return lists[j];}));
 }
 let current=0;
 const locate=i=>{if(i<starts[current]||i>=starts[current]+chunks[current].rowCount){let lo=0,hi=chunks.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(starts[mid]<=i)lo=mid;else hi=mid-1;}current=lo;}return current;};
 const decode=i=>{
  const k=locate(i),chunk=chunks[k],r=i-starts[k],row=new Array(width);
  for(let j=0;j<width;j++){
   const c=chunk.columns[j],list=dicts[k][j];let v=null;
   if(c.kind==='boolean'){const b=c.values[r];v=b===0?null:b===2;}
   else if(c.kind==='text'){const code=c.codes[r];v=code?list[code-1]:null;}
   else if(c.kind==='mixed'){const t=c.tags[r];v=t===0?null:t===1?c.numbers[r]:t===2?list[c.codes[r]-1]:t===4;}
   else v=c.valid[r]?c.values[r]:null;
   row[j]=v;
  }
  return row;
 };
 return new Proxy(new Array(n),{get(target,key,receiver){
  if(typeof key==='string'){const i=Number(key);if(Number.isSafeInteger(i)&&i>=0&&String(i)===key)return i<n?decode(i):undefined;}
  return Reflect.get(target,key,receiver);
 },set(){return false;},defineProperty(){return false;},deleteProperty(){return false;}});
}
export function createIngestionService({prepare,dispatch,isCurrent,importsEnabled=false}){
 if(typeof prepare!=='function'||typeof dispatch!=='function'||typeof isCurrent!=='function')fail('INVALID_INGESTION_PROTOCOL','Invalid ingestion service');
 const enabled=()=>{if(importsEnabled!==true)fail('IMPORTS_DISABLED','File imports are not enabled for this workspace');};
 async function discoverSource(args,signal,progress){
  enabled();
  const s=sourceOf(args,{requireFingerprint:false});
  const fingerprint=await fingerprintBlob(s.blob,{maxBytes:INGESTION_CEILINGS.maxSourceBytes,signal});
  progress?.(Math.floor(s.blob.size/2));
  // An explicit Excel location (e.g. a typed range) gets a bounded preview of
  // that location only; the caller's source must match the fingerprint.
  let location=null;
  if(args.location!==undefined){
   if(s.kind!=='excel')fail('INVALID_INGESTION_REQUEST','Only Excel sources accept a location preview');
   const source=normalizeSource(args.source);
   if(source.fingerprint.sha256!==fingerprint.sha256||source.fingerprint.size!==fingerprint.size)fail('INVALID_SOURCE_LOCATION','Source changed since it was opened');
   location=normalizeLocation(args.location,source);
  }
  const discovery=await prepare({blob:s.blob,expected:{size:fingerprint.size,sha256:fingerprint.sha256},width:1,signal,
   request:{mode:location?'preview':'discover',format:s.format,options:adapterOptions(args.options,s.kind,location)},onProgress:n=>progress?.(Math.floor(s.blob.size/2)+Math.floor(n/2))});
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
  return {plan,location,request:{format:s.format,options,import:{columns,headers,parser}}};
 }
 function expectedOf(s,args){
  if(s.source)return {size:s.source.fingerprint.size,sha256:s.source.fingerprint.sha256};
  // Clipboard/manual text is produced in this session; its digest is still
  // computed here, in the worker, and bound for the remainder of the task.
  return null;
 }
 async function validateSource(args,signal,progress){
  enabled();
  const s=sourceOf(args,{requireFingerprint:true}),spec=importSpec(args,s);
  const expected=expectedOf(s,args)??await fingerprintBlob(s.blob,{maxBytes:INGESTION_CEILINGS.maxSourceBytes,signal});
  return prepare({blob:s.blob,expected:{size:expected.size,sha256:expected.sha256},width:1,signal,request:{...spec.request,mode:'validate'},onProgress:n=>progress?.(n)});
 }
 async function importSource(args,signal,progress){
  enabled();
  const s=sourceOf(args,{requireFingerprint:true}),spec=importSpec(args,s);
  const key=args.registrationKey;
  if(typeof key!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(key))fail('INVALID_REGISTRATION_KEY','A stable registration key is required');
  // Retries re-parse and go through the registration ledger, which returns the
  // committed dataset for identical data and rejects different data for the key.
  const expected=expectedOf(s,args)??await fingerprintBlob(s.blob,{maxBytes:INGESTION_CEILINGS.maxSourceBytes,signal});
  const total=s.blob.size;
  let staged=await prepare({blob:s.blob,expected:{size:expected.size,sha256:expected.sha256},width:spec.plan.columns.length,signal,request:{...spec.request,mode:'import'},onProgress:n=>progress?.(n)});
  if(!isCurrent())fail('ABORTED','Workspace changed before registration');
  // An empty stage is never registered (SEC-11).
  if(!Number.isSafeInteger(staged.rows)||staged.rows<1)fail('INVALID_SOURCE_DATA','The selected data contains no rows');
  const width=spec.plan.columns.length;
  const rows=lazyRows(staged.chunks,width,staged.dictionaryScope??'task');
  const stagedRows=staged.rows,stagedBytes=staged.bytes;staged=null;
  const source={kind:s.kind};
  const filename=filenameOf(args.filename);if(filename&&['excel','csv','tsv','json'].includes(s.kind))source.filename=filename;
  if(spec.location?.sheet)source.sheet=spec.location.sheet.name;
  if(spec.location?.table)source.table=spec.location.table.name;
  if(spec.location?.address){const a=spec.location.address,col=n=>{let s='';for(;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};source.range=col(a.firstColumn)+a.firstRow+':'+col(a.lastColumn)+a.lastRow;}
  if(spec.request.options.delimiter)source.delimiter=spec.request.options.delimiter;
  if(spec.request.options.encoding)source.encoding=spec.request.options.encoding;
  const input={name:spec.plan.name,source,columns:spec.plan.columns.map(c=>({...c})),rows};
  if(!isCurrent()||signal?.aborted)fail('ABORTED','Import cancelled before registration');
  const dataset=await dispatch('register',{input,registrationKey:key},signal,(done,n)=>progress?.(total+Math.floor(total*done/n)));
  try{bindConfigurationColumnIds(spec.plan,dataset.columns);}
  catch(e){try{dispatch('delete',{id:dataset.id,version:dataset.version});}catch{}throw e;}
  return {dataset,rows:stagedRows,bytes:stagedBytes};
 }
 return Object.freeze({discoverSource,validateSource,importSource});
}
