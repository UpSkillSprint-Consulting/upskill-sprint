import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
import {TEMPORAL_TYPES,isTemporalValue} from './temporal.mjs';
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
export function validateBatch(v,identity,{width,maxBatchBytes,maxRows=DEFAULT_LIMITS.rows}={}){
 const t=normalizeTaskIdentity(identity);integer(width,1,DEFAULT_LIMITS.columns);integer(maxBatchBytes,1);integer(maxRows,1,DEFAULT_LIMITS.rows);
 envelope(v,'batch',['sequence','rowCount','columns'],t);
 const sequence=integer(v.sequence,1),rows=integer(v.rowCount,1,maxRows);
 if(!Array.isArray(v.columns)||v.columns.length!==width||rows*width>DEFAULT_LIMITS.cells)fail('Invalid batch dimensions');
 dense(v.columns);
 let bytes=0,stringUnits=0,metadataUnits=0;const buffers=new Set();
 function charge(a){if(!(a.buffer instanceof ArrayBuffer)||a.byteOffset!==0||a.byteLength!==a.buffer.byteLength||buffers.has(a.buffer))fail('Nonexclusive batch buffer');buffers.add(a.buffer);bytes+=a.byteLength;if(bytes>maxBatchBytes)fail('Batch byte budget exceeded');}
 for(const c of Array.from(v.columns)){
  metadataUnits+=1;
  if(['number','integer',...TEMPORAL_TYPES].includes(c?.kind)){
   exact(c,['kind','values','valid']);if(!(c.values instanceof Float64Array)||!(c.valid instanceof Uint8Array)||c.values.length!==rows||c.valid.length!==rows)fail('Invalid numeric column');charge(c.values);charge(c.valid);
   for(let i=0;i<rows;i++)if(c.valid[i]!==0&&c.valid[i]!==1||!Number.isFinite(c.values[i])||c.valid[i]===0&&!Object.is(c.values[i],0)||c.valid[i]===1&&(c.kind==='integer'&&!Number.isSafeInteger(c.values[i])||TEMPORAL_TYPES.includes(c.kind)&&!isTemporalValue(c.values[i],c.kind)))fail('Invalid numeric cell');
  }else if(c?.kind==='text'){
   exact(c,['kind','codes','dictionary']);if(!(c.codes instanceof Uint32Array)||c.codes.length!==rows||!Array.isArray(c.dictionary)||c.dictionary.length>rows)fail('Invalid text column');charge(c.codes);
   dense(c.dictionary);const unique=new Set();for(const s of Array.from(c.dictionary)){if(typeof s!=='string'||unique.has(s))fail('Invalid dictionary');unique.add(s);metadataUnits+=1+s.length;bytes+=4+2*s.length;if(bytes>maxBatchBytes)fail('Batch byte budget exceeded');}
   const used=new Set();for(const n of c.codes){if(n>c.dictionary.length)fail('Invalid dictionary code');if(n){used.add(n);stringUnits+=c.dictionary[n-1].length;if(stringUnits>DEFAULT_LIMITS.stringUnits)fail('Batch text budget exceeded');}}if(used.size!==c.dictionary.length)fail('Unused dictionary entry');
   }else if(c?.kind==='mixed'){
   exact(c,['kind','tags','numbers','codes','dictionary']);
   if(!(c.tags instanceof Uint8Array)||!(c.numbers instanceof Float64Array)||!(c.codes instanceof Uint32Array)||[c.tags,c.numbers,c.codes].some(a=>a.length!==rows)||!Array.isArray(c.dictionary)||c.dictionary.length>rows)fail('Invalid mixed column');
   charge(c.tags);charge(c.numbers);charge(c.codes);
   dense(c.dictionary);const unique=new Set(),used=new Set();
   for(const s of Array.from(c.dictionary)){if(typeof s!=='string'||unique.has(s))fail('Invalid mixed dictionary');unique.add(s);metadataUnits+=1+s.length;bytes+=4+2*s.length;if(bytes>maxBatchBytes)fail('Batch byte budget exceeded');}
   for(let i=0;i<rows;i++){const tag=c.tags[i],n=c.numbers[i],code=c.codes[i];if(tag>4||!Number.isFinite(n)||tag!==1&&!Object.is(n,0)||tag!==2&&code!==0||tag===2&&(code===0||code>c.dictionary.length))fail('Invalid mixed cell');if(tag===2){used.add(code);stringUnits+=c.dictionary[code-1].length;if(stringUnits>DEFAULT_LIMITS.stringUnits)fail('Batch text budget exceeded');}}
   if(used.size!==c.dictionary.length)fail('Unused dictionary entry');
  }else if(c?.kind==='boolean'){
   exact(c,['kind','values']);if(!(c.values instanceof Uint8Array)||c.values.length!==rows)fail('Invalid boolean column');charge(c.values);for(const n of c.values)if(n>2)fail('Invalid boolean code');
  }else fail('Unsupported column encoding');
 }
 return Object.freeze({sequence,rows,cells:rows*width,stringUnits,bytes,metadataUnits,transfer:Object.freeze([...buffers])});
}
export function validateProgress(v,identity,total,previous=0){const t=normalizeTaskIdentity(identity);envelope(v,'progress',['completed','total'],t);integer(total,1);if(v.total!==total)fail('Changed task total');const completed=integer(v.completed,1,total);if(completed<=previous)fail('Non-increasing progress');return completed;}
export function validateResult(v,identity,{batches,rows}={}){const t=normalizeTaskIdentity(identity);envelope(v,'result',['batches','rows','sha256'],t);integer(batches);integer(rows);if(v.batches!==batches||v.rows!==rows||typeof v.sha256!=='string'||!/^[a-f0-9]{64}$/.test(v.sha256))fail('Invalid terminal result');return Object.freeze({batches,rows,sha256:v.sha256});}
