import {normalizeReshape} from './ingest/reshape.mjs';
import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
import {TEMPORAL_TYPES,isTemporalValue} from './temporal.mjs';
import {EXCEL_ERRORS} from './ingest/cells.mjs';
export const INGESTION_PROTOCOL=1;
const fail=message=>{throw new DataError('INVALID_INGESTION_PROTOCOL',message);};
const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('Invalid integer');return v;};
const id=v=>{if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(v))fail('Invalid task identity');return v;};
function exact(v,keys){if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))fail('Invalid message schema');}
export function normalizeTaskIdentity(v){exact(v,['requestId','epoch','taskId']);return Object.freeze({requestId:id(v.requestId),epoch:integer(v.epoch),taskId:id(v.taskId)});}
function dense(a){if(!Array.isArray(a)||Object.keys(a).length!==a.length)fail('Noncanonical array');for(let i=0;i<a.length;i++)if(!Object.hasOwn(a,i))fail('Sparse array');}
const common=['protocol','kind','requestId','epoch','taskId'];
function envelope(v,kind,fields,identity){exact(v,[...common,...fields]);if(v.protocol!==INGESTION_PROTOCOL||v.kind!==kind||v.requestId!==identity.requestId||v.epoch!==identity.epoch||v.taskId!==identity.taskId)fail('Unexpected task envelope');}
export function makeTaskMessage(identity,kind,fields={}){const t=normalizeTaskIdentity(identity);if(!['ack','cancel'].includes(kind))fail('Unsupported parent message');exact(fields,kind==='ack'?['sequence']:[]);return Object.freeze({protocol:1,kind,...t,...(kind==='ack'?{sequence:integer(fields.sequence,1)}:{})});}
// Internal wire contract. Limits are required caller inputs, not production policy.
// Columnar batches are a deliberately bounded subset; unsupported types must not
// be coerced. Numeric validity bitmap is one byte per row (0 missing, 1 present).
// dictionaries (optional, task scope): one {list:string[]} per column. Batch
// dictionaries then carry only values new to the task, codes index the
// cumulative list, and each value's metadata/bytes are charged once per task.
// Without it, dictionaries are batch-scoped (legacy fixtures).
export function validateBatch(v,identity,{width,maxBatchBytes,maxRows=DEFAULT_LIMITS.rows,dictionaries}={}){
 const t=normalizeTaskIdentity(identity);integer(width,1,DEFAULT_LIMITS.columns);integer(maxBatchBytes,1);integer(maxRows,1,DEFAULT_LIMITS.rows);
 envelope(v,'batch',['sequence','rowCount','columns'],t);
 const sequence=integer(v.sequence,1),rows=integer(v.rowCount,1,maxRows);
 if(!Array.isArray(v.columns)||v.columns.length!==width||rows*width>DEFAULT_LIMITS.cells)fail('Invalid batch dimensions');
 dense(v.columns);
 let bytes=0,stringUnits=0,metadataUnits=0;const buffers=new Map();
 // Independent per-kind value accounting (1.3.1D); never taken from the child.
 const values={numeric:0,boolean:0,text:0,mixed:0,missing:0};
 if(dictionaries!==undefined&&(!Array.isArray(dictionaries)||dictionaries.length!==width))fail('Invalid dictionary state');
 const additions=[];let col=-1;
 // Shared dictionary check: new entries unique (also against the task) and used.
 const dictionary=(c,codesUsed)=>{
  const prior=dictionaries?.[col]?.list??[],priorSet=dictionaries?.[col]?.set;
  dense(c.dictionary);const unique=new Set();
  for(const s of Array.from(c.dictionary)){if(typeof s!=='string'||unique.has(s)||priorSet?.has(s))fail('Invalid dictionary');unique.add(s);metadataUnits+=1+s.length;bytes+=4+2*s.length;if(bytes>maxBatchBytes)fail('Batch byte budget exceeded');}
  return {prior,size:prior.length+c.dictionary.length,text:n=>n<=prior.length?prior[n-1]:c.dictionary[n-prior.length-1]};
 };
 function charge(a){
  if(!(a.buffer instanceof ArrayBuffer)||a.byteLength===0)fail('Invalid batch buffer');
  let ranges=buffers.get(a.buffer);
  if(!ranges){ranges=[];buffers.set(a.buffer,ranges);bytes+=a.buffer.byteLength;if(bytes>maxBatchBytes)fail('Batch byte budget exceeded');}
  const start=a.byteOffset,end=start+a.byteLength;
  if(ranges.some(([lo,hi])=>start<hi&&end>lo))fail('Overlapping batch buffer views');
  ranges.push([start,end]);
 }
 for(const c of Array.from(v.columns)){
  metadataUnits+=1;col++;additions[col]=null;
  if(['number','integer',...TEMPORAL_TYPES].includes(c?.kind)){
   exact(c,['kind','values','valid']);if(!(c.values instanceof Float64Array)||!(c.valid instanceof Uint8Array)||c.values.length!==rows||c.valid.length!==rows)fail('Invalid numeric column');charge(c.values);charge(c.valid);
   for(let i=0;i<rows;i++){if(c.valid[i]===1)values.numeric++;else values.missing++;}
   for(let i=0;i<rows;i++)if(c.valid[i]!==0&&c.valid[i]!==1||!Number.isFinite(c.values[i])||c.valid[i]===0&&!Object.is(c.values[i],0)||c.valid[i]===1&&(c.kind==='integer'&&!Number.isSafeInteger(c.values[i])||TEMPORAL_TYPES.includes(c.kind)&&!isTemporalValue(c.values[i],c.kind)))fail('Invalid numeric cell');
  }else if(c?.kind==='text'){
   exact(c,['kind','codes','dictionary']);if(!(c.codes instanceof Uint32Array)||c.codes.length!==rows||!Array.isArray(c.dictionary)||c.dictionary.length>rows)fail('Invalid text column');charge(c.codes);
   const d=dictionary(c);const used=new Set();
   for(const n of c.codes){if(n>d.size)fail('Invalid dictionary code');if(!n)values.missing++;else{values.text++;if(n>d.prior.length)used.add(n);stringUnits+=d.text(n).length;if(stringUnits>DEFAULT_LIMITS.stringUnits)fail('Batch text budget exceeded');}}
   if(used.size!==c.dictionary.length)fail('Unused dictionary entry');additions[col]=Array.from(c.dictionary);
   }else if(c?.kind==='mixed'){
   exact(c,['kind','tags','numbers','codes','dictionary']);
   if(!(c.tags instanceof Uint8Array)||!(c.numbers instanceof Float64Array)||!(c.codes instanceof Uint32Array)||[c.tags,c.numbers,c.codes].some(a=>a.length!==rows)||!Array.isArray(c.dictionary)||c.dictionary.length>rows)fail('Invalid mixed column');
   charge(c.tags);charge(c.numbers);charge(c.codes);
   const d=dictionary(c),used=new Set();
   for(let i=0;i<rows;i++){const tag=c.tags[i],n=c.numbers[i],code=c.codes[i];if(tag>4||!Number.isFinite(n)||tag!==1&&!Object.is(n,0)||tag!==2&&code!==0||tag===2&&(code===0||code>d.size))fail('Invalid mixed cell');if(tag===0)values.missing++;else values.mixed++;if(tag===2){if(code>d.prior.length)used.add(code);stringUnits+=d.text(code).length;if(stringUnits>DEFAULT_LIMITS.stringUnits)fail('Batch text budget exceeded');}}
   if(used.size!==c.dictionary.length)fail('Unused dictionary entry');additions[col]=Array.from(c.dictionary);
  }else if(c?.kind==='boolean'){
   exact(c,['kind','values']);if(!(c.values instanceof Uint8Array)||c.values.length!==rows)fail('Invalid boolean column');charge(c.values);for(const n of c.values){if(n>2)fail('Invalid boolean code');if(n)values.boolean++;else values.missing++;}
  }else fail('Unsupported column encoding');
 }
 // A shared backing buffer must be represented completely by disjoint views.
 // This prevents hidden transfer amplification while permitting packed batches.
 for(const [buffer,ranges] of buffers){if(ranges.reduce((n,[lo,hi])=>n+hi-lo,0)!==buffer.byteLength)fail('Incomplete batch buffer coverage');}
 return Object.freeze({sequence,rows,cells:rows*width,stringUnits,bytes,metadataUnits,values:Object.freeze(values),additions:Object.freeze(additions),transfer:Object.freeze([...buffers.keys()])});
}
// V-10: child liveness after the last byte. Strictly increasing work counter;
// it renews only the idle budget and never the absolute task deadline.
export function validateActivity(v,identity,previous=0){const t=normalizeTaskIdentity(identity);envelope(v,'activity',['units'],t);if(!Number.isSafeInteger(v.units)||v.units<=previous||v.units>2147483647)fail('Invalid activity');return v.units;}
export function validateProgress(v,identity,total,previous=0){const t=normalizeTaskIdentity(identity);envelope(v,'progress',['completed','total'],t);integer(total,1);if(v.total!==total)fail('Changed task total');const completed=integer(v.completed,1,total);if(completed<=previous)fail('Non-increasing progress');return completed;}
export function validateResult(v,identity,{batches,rows}={}){const t=normalizeTaskIdentity(identity);envelope(v,'result',['batches','rows','sha256'],t);integer(batches);integer(rows);if(v.batches!==batches||v.rows!==rows||typeof v.sha256!=='string'||!/^[a-f0-9]{64}$/.test(v.sha256))fail('Invalid terminal result');return Object.freeze({batches,rows,sha256:v.sha256});}

// ---- Phase 1.3 adapter requests and bounded discovery (parent <-> child) ----
export const INGESTION_FORMATS=Object.freeze(['xlsx','xlsm','csv','tsv','json']);
const DISCOVERY_LIMITS=Object.freeze({nodes:60000,textUnits:400000,depth:10,locations:512,previewRows:50,previewCells:10000});
// Bounded check of a plain data tree (strings, finite numbers, booleans,
// null, arrays, plain objects). Returns a structurally fresh copy made of
// null-prototype objects; '__proto__' keys and symbols are rejected, so neither
// input data nor inherited properties can affect keyed lookups (XS-12).
export function plainData(value,{nodes=20000,textUnits=200000,depth=8}={}){
 let n=0,units=0;
 const walk=(v,d)=>{
  if(++n>nodes||d>depth)fail('Message structure exceeds bounds');
  if(v===null||typeof v==='boolean')return v;
  if(typeof v==='number'){if(!Number.isFinite(v))fail('Non-finite number');return v;}
  if(typeof v==='string'){units+=v.length;if(units>textUnits)fail('Message text exceeds bounds');return v;}
  if(Array.isArray(v)){dense(v);return Array.from(v,x=>walk(x,d+1));}
  if(v&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)){
   const out=Object.create(null);
   for(const k of Object.keys(v)){if(k.length>256||k==='__proto__')fail('Invalid key');units+=k.length;out[k]=walk(v[k],d+1);}
   if(Object.getOwnPropertySymbols(v).length)fail('Invalid key');
   return out;
  }
  fail('Unsupported message value');
 };
 return walk(value,0);
}
const excelErrorCodes=new Set(EXCEL_ERRORS);
// Structured clone drops freezing, so raw cells are rebuilt from exact shapes.
export function reviveRawCell(v){
 if(v===null||typeof v==='boolean'||typeof v==='string')return v;
 if(typeof v==='number'){if(!Number.isFinite(v))fail('Invalid preview cell');return v;}
 if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype){
  const keys=Object.keys(v).sort().join(',');
  if(keys==='error'&&excelErrorCodes.has(v.error))return Object.freeze({error:v.error});
  if(keys==='uncached'&&v.uncached===true)return Object.freeze({uncached:true});
  if(keys==='kind,serial'&&typeof v.serial==='number'&&Number.isFinite(v.serial)&&['date','time','datetime'].includes(v.kind))return Object.freeze({serial:v.serial,kind:v.kind});
 }
 fail('Invalid preview cell');
}
const TYPES=['unknown','number','integer','text','boolean','date','time','datetime','duration','mixed'];
export function normalizeIngestionRequest(v){
 exact(v,v?.mode==='import'||v?.mode==='validate'?['mode','format','options','import']:['mode','format','options']);
 if(!['discover','preview','validate','import'].includes(v.mode)||!INGESTION_FORMATS.includes(v.format))fail('Invalid ingestion request');
 const options=plainData(v.options,{nodes:2000,textUnits:20000,depth:6});
 if(!options||typeof options!=='object'||Array.isArray(options))fail('Invalid adapter options');
 const out={mode:v.mode,format:v.format,options};
 if(v.mode==='import'||v.mode==='validate'){
  const i=v.import;exact(i,i?.reshape===undefined?['columns','headers','parser']:['columns','headers','parser','reshape']);
  if(!Array.isArray(i.columns)||!i.columns.length||i.columns.length>DEFAULT_LIMITS.columns||!Array.isArray(i.headers)||i.headers.length!==i.columns.length)fail('Invalid import columns');
  dense(i.columns);dense(i.headers);
  const columns=Array.from(i.columns,c=>{
   if(!c||typeof c!=='object'||Array.isArray(c))fail('Invalid import column');
   const keys=Object.keys(c);if(keys.some(k=>!['name','type','missingTokens','temporal'].includes(k))||typeof c.name!=='string'||!c.name||c.name.length>4096||!TYPES.includes(c.type))fail('Invalid import column');
   const col={name:c.name,type:c.type};
   if(c.missingTokens!==undefined){if(!Array.isArray(c.missingTokens)||c.missingTokens.length>100||c.missingTokens.some(t=>typeof t!=='string'||t.length>256))fail('Invalid missing tokens');col.missingTokens=[...c.missingTokens];}
   if(c.temporal!==undefined){const t=plainData(c.temporal,{nodes:8,textUnits:600,depth:1});if(Object.keys(t).some(k=>!['timezone','durationUnit','sourceFormat'].includes(k)||typeof t[k]!=='string'))fail('Invalid temporal options');col.temporal=t;}
   return Object.freeze(col);
  });
  const headers=Array.from(i.headers,h=>{if(h!==null&&(typeof h!=='string'||h.length>32767))fail('Invalid expected header');return h;});
  const parser=plainData(i.parser,{nodes:8,textUnits:64,depth:1});
  if(Object.keys(parser).some(k=>!['decimalSeparator','trimWhitespace'].includes(k))||parser.decimalSeparator!==undefined&&!['.',','].includes(parser.decimalSeparator)||parser.trimWhitespace!==undefined&&typeof parser.trimWhitespace!=='boolean')fail('Invalid parser options');
  const reshape=i.reshape===undefined?undefined:normalizeReshape(i.reshape);
  if(reshape&&reshape.columns.length!==columns.length)fail('Import layout does not match the columns');
  out.import=Object.freeze({columns:Object.freeze(columns),headers:Object.freeze(headers),parser:Object.freeze(parser),...(reshape?{reshape}:{})});
 }
 return Object.freeze(out);
}
// Terminal discovery message from the child. Bounded and prototype-free; preview
// cells revived to canonical raw cells. Location descriptors are validated by
// the workspace against the source contract when a user selects one.
export const PREVIEW_TEXT_LIMITS=Object.freeze({cellUnits:4096,previewUnits:100000,totalUnits:2000000});
export function validateDiscovery(v,identity){
 const t=normalizeTaskIdentity(identity);envelope(v,'discovery',['discovery'],t);
 const d=v.discovery;
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.getPrototypeOf(d)!==Object.prototype||!Array.isArray(d.locations)||d.locations.length>DISCOVERY_LIMITS.locations||!d.previews||typeof d.previews!=='object'||Array.isArray(d.previews)||Object.getPrototypeOf(d.previews)!==Object.prototype)fail('Invalid discovery');
 const {previews,...rest}=d;
 const meta=plainData(rest,{nodes:DISCOVERY_LIMITS.nodes,textUnits:DISCOVERY_LIMITS.textUnits,depth:DISCOVERY_LIMITS.depth});
 // Null-prototype result keyed only by location ids (SEC-02); preview text is
 // bounded per cell, per preview and in total at this trust boundary (SEC-01).
 const out=Object.create(null);let cells=0,total=0,infoUnits=0;
 const keys=Object.keys(previews);if(keys.length>DISCOVERY_LIMITS.locations)fail('Too many previews');
 for(const k of keys){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(k)||k==='__proto__')fail('Invalid preview key');
  const p=previews[k];if(p===null)continue;
  if(typeof p!=='object'||Array.isArray(p)||Object.getPrototypeOf(p)!==Object.prototype||!Array.isArray(p.rows)||p.rows.length>DISCOVERY_LIMITS.previewRows)fail('Invalid preview');
  let units=0;
  const count=x=>{if(typeof x==='string'){if(x.length>PREVIEW_TEXT_LIMITS.cellUnits)fail('Preview cell text exceeds bounds');units+=x.length;}};
  const rows=Array.from(p.rows,r=>{if(!Array.isArray(r)||r.length>DEFAULT_LIMITS.columns)fail('Invalid preview row');dense(r);cells+=r.length;if(cells>DISCOVERY_LIMITS.previewCells*8)fail('Preview exceeds bounds');const row=Object.freeze(Array.from(r,c=>{const x=reviveRawCell(c);count(x);return x;}));return row;});
  const {rows:_r,...info}=p;
  const infoData=plainData(info,{nodes:4000,textUnits:200000,depth:4});
  for(const h of Array.isArray(infoData.headers)?infoData.headers:[])count(h);
  infoUnits+=JSON.stringify(infoData).length;
  if(units>PREVIEW_TEXT_LIMITS.previewUnits)fail('Preview text exceeds bounds');
  total+=units;if(total+infoUnits>PREVIEW_TEXT_LIMITS.totalUnits)fail('Discovery text exceeds bounds');
  out[k]=Object.freeze({...infoData,rows:Object.freeze(rows)});
 }
 return Object.freeze({...meta,previews:Object.freeze(out)});
}

// ABORTED and TIMEOUT are parent-owned outcomes; a child cannot claim them (SEC-06).
export const INGESTION_FAILURE_CODES=Object.freeze(['INVALID_SOURCE_DATA','UNSUPPORTED_SOURCE','DATASET_LIMIT','INVALID_SOURCE_LOCATION','INVALID_ZIP','INVALID_CONFIGURATION','INVALID_INGESTION_PROTOCOL']);
const FAILURE_CODES=new Set(INGESTION_FAILURE_CODES);
export function normalizeIngestionFailure(error,{allowedCodes=INGESTION_FAILURE_CODES,fallbackCode='INVALID_SOURCE_DATA',fallbackMessage='The file could not be read'}={}){
 if(error instanceof DataError&&(allowedCodes===null||allowedCodes.includes(error.code)))return Object.freeze({code:error.code,message:String(error.message)});
 if(error instanceof RangeError)return Object.freeze({code:'DATASET_LIMIT',message:'The file exceeds available resource limits'});
 return Object.freeze({code:fallbackCode,message:fallbackMessage});
}
// Child failure is reported to the user, so the text is bounded and stripped of
// control characters; it never carries stacks, paths or raw file contents.
export function validateFailure(v,identity){
 const t=normalizeTaskIdentity(identity);envelope(v,'failure',['code','message'],t);
 if(!FAILURE_CODES.has(v.code)||typeof v.message!=='string'||v.message.length>300||/[\u0000-\u001f\u007f]/.test(v.message))fail('Invalid failure message');
 // Strip bidi overrides and invisible format characters; C0/C1 controls and
 // line/paragraph separators become spaces.
 const text=v.message.replace(/[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb]/g,'').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g,' ').trim();
 // Lone surrogates (malformed or truncated text) become U+FFFD.
 return new DataError(v.code,text.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,'\ufffd')||'The file could not be read');
}
export function validateReport(v,identity){
 const t=normalizeTaskIdentity(identity);envelope(v,'report',['report'],t);
 const r=plainData(v.report,{nodes:30000,textUnits:100000,depth:4});
 if(!r||typeof r!=='object'||Array.isArray(r)||!Number.isSafeInteger(r.rows)||r.rows<0||!Number.isSafeInteger(r.invalid)||r.invalid<0||!Array.isArray(r.columns)||r.columns.length<1||r.columns.length>DEFAULT_LIMITS.columns||!Array.isArray(r.examples)||r.examples.length>20)fail('Invalid validation report');
 // Exact shapes (SEC-07): integer counters per column in index order.
 const counters=['present','missing','blank','token','error','uncached','convertedText','dateAsNumber','invalid'];
 r.columns.forEach((c,i)=>{if(!c||typeof c!=='object'||Array.isArray(c)||c.index!==i||Object.keys(c).some(k=>k!=='index'&&k!=='censored'&&!counters.includes(k))||counters.some(k=>!Number.isSafeInteger(c[k])||c[k]<0)||
  c.censored!==undefined&&(!Number.isSafeInteger(c.censored)||c.censored<0))fail('Invalid validation report column');});
 // V-15: counters must be internally consistent. Every data cell has exactly
 // one outcome (present, missing, blank, token, error, uncached or invalid);
 // conversion counters are subsets of present; the invalid total is the sum
 // of the column counts; the shape is within the dataset ceilings.
 if(r.rows>DEFAULT_LIMITS.rows||r.rows*r.columns.length>DEFAULT_LIMITS.cells)fail('Validation report exceeds dataset ceilings');
 let invalidSum=0;
 for(const c of r.columns){
  const outcomes=c.present+c.missing+c.blank+c.token+c.error+c.uncached+c.invalid;
  if(outcomes!==r.rows||c.convertedText+c.dateAsNumber+(c.censored??0)>c.present)fail('Inconsistent validation report counters');
  invalidSum+=c.invalid;
 }
 if(invalidSum!==r.invalid||r.examples.length>Math.min(20,r.invalid))fail('Inconsistent validation report counters');
 for(const e of r.examples)if(!e||typeof e!=='object'||!['column,reason,row','column,reason,row,sourceRow'].includes(Object.keys(e).sort().join())||e.sourceRow!==undefined&&(!Number.isSafeInteger(e.sourceRow)||e.sourceRow<e.row)||!Number.isSafeInteger(e.row)||e.row<1||!Number.isSafeInteger(e.column)||e.column<0||e.column>=r.columns.length||typeof e.reason!=='string'||e.reason.length>200)fail('Invalid validation example');
 for(const e of r.examples)if(e.row>r.rows||r.columns[e.column].invalid<1)fail('Inconsistent validation report examples');
 return Object.freeze(r);
}

// Task-scoped dictionary state for validateBatch; apply() after acceptance.
export function createDictionaryState(width){
 const state=Array.from({length:width},()=>({list:[],set:new Set()}));
 return Object.freeze({state,apply(additions){additions.forEach((a,j)=>{if(a)for(const s of a){state[j].list.push(s);state[j].set.add(s);}});}});
}
