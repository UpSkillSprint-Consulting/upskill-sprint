// Phase 1.3 JSON adapter (discover/read). JSON is not row-streamable in
// general, so the whole source (bounded by the 50 MiB source ceiling) is read
// in 64 KiB Blob slices, decoded as strict UTF-8, parsed by the bounded
// json-reader, and then tabulated. Tabulation policy (fail closed):
//  (a) array of objects (records): columns = union of keys in first-seen order;
//      missing property -> null; explicit null -> null.
//  (b) array of arrays (rows): optional header row (hasHeaders; header cells
//      text or null); ragged rows fail unless raggedRows:'pad' (pads with null).
//  (c) column-oriented object {"col":[...],...}: equal-length arrays. A
//      single-member object whose array holds only objects or only arrays is
//      NOT treated as columnar; it is a wrapper that needs request.path.
//  (d) any other placement (e.g. {"data":[...]}) only via an explicit
//      request.path (RFC 6901 JSON Pointer, <= 8 segments) naming an array of
//      shape (a)/(b). discover() lists candidate paths (root, depth 1, depth 2,
//      walking object members only).
// Cells: string/number/boolean/null map to raw cells. Nested arrays/objects
// fail with INVALID_SOURCE_DATA (row/column named) unless nested:'json-text',
// which stores compact JSON text in source key order, bounded by the cell limit.
// Empty array -> zero rows; empty object, scalars or mixed element kinds ->
// UNSUPPORTED_SOURCE. See docs/upskillsprint-plotly/PHASE_1_3_PARSER_CONTRACT.md.
import {DataError,DEFAULT_LIMITS} from '../dataset.mjs';
import {INGESTION_CEILINGS} from '../ingestion-policy.mjs';
import {JSON_LIMITS,JsonObject,jsonLimits,createUtf8Decoder,parseJsonTextAsync,serializeJson,yieldToEventLoop} from './json-reader.mjs';

export const JSON_FORMAT='json';
export const JSON_LOCATION=Object.freeze({id:'file',kind:'file',label:'JSON file'});
export const PREVIEW_LIMITS=Object.freeze({rows:50,cells:10000,textUnits:100000});
export const SLICE_BYTES=65536;
export const MAX_POINTER_SEGMENTS=8;
export const MAX_CANDIDATES=64;
export const ADAPTER_LIMITS=Object.freeze({maxSourceBytes:INGESTION_CEILINGS.maxSourceBytes,rows:DEFAULT_LIMITS.rows,columns:DEFAULT_LIMITS.columns,cells:DEFAULT_LIMITS.cells});
const ROW_YIELD=4096;
const fail=(code,message)=>{throw new DataError(code,message);};
const abortCheck=signal=>{if(signal?.aborted)fail('ABORTED','JSON import cancelled');};

// Limits may only be lowered. Reader keys go to json-reader; the rest are
// tabulation limits. sliceBytes (1..65536) exists for chunk-boundary testing.
function limitsOf(ctx){
 const given=ctx?.limits;
 if(given!==undefined&&(!given||typeof given!=='object'||Array.isArray(given)))fail('DATASET_LIMIT','Invalid JSON adapter limits');
 const reader={},table={...ADAPTER_LIMITS,sliceBytes:SLICE_BYTES};
 for(const key of Object.keys(given||{})){
  const v=given[key];
  if(Object.hasOwn(JSON_LIMITS,key)){reader[key]=v;continue;}
  if(!Object.hasOwn(table,key)||!Number.isSafeInteger(v)||v<1||v>table[key])fail('DATASET_LIMIT','Invalid JSON adapter limit');
  table[key]=v;
 }
 return {reader:jsonLimits(reader),table};
}
const REQUEST_KEYS=['path','hasHeaders','raggedRows','nested'];
function requestOf(request){
 if(request===undefined)request={};
 if(!request||typeof request!=='object'||Array.isArray(request))fail('INVALID_SOURCE_LOCATION','JSON request must be an object');
 for(const key of Object.keys(request))if(!REQUEST_KEYS.includes(key))fail('INVALID_SOURCE_LOCATION','Unsupported JSON request field');
 const {path='',hasHeaders=false,raggedRows='error',nested='reject'}=request;
 if(typeof hasHeaders!=='boolean')fail('INVALID_SOURCE_LOCATION','hasHeaders must be boolean');
 if(!['error','pad'].includes(raggedRows))fail('INVALID_SOURCE_LOCATION','raggedRows must be "error" or "pad"');
 if(!['reject','json-text'].includes(nested))fail('INVALID_SOURCE_LOCATION','nested must be "reject" or "json-text"');
 return {segments:pointer(path),path,hasHeaders,raggedRows,nested};
}
// RFC 6901 JSON Pointer -> decoded segments.
export function pointer(path){
 if(typeof path!=='string'||path.length>MAX_POINTER_SEGMENTS*(JSON_LIMITS.maxKeyUnits*2+1))fail('INVALID_SOURCE_LOCATION','Invalid JSON path');
 if(path==='')return [];
 if(path[0]!=='/'||/~(?![01])/.test(path))fail('INVALID_SOURCE_LOCATION','Invalid JSON path');
 const segments=path.slice(1).split('/');
 if(segments.length>MAX_POINTER_SEGMENTS)fail('INVALID_SOURCE_LOCATION','JSON path has too many segments');
 return segments.map(s=>s.replace(/~1/g,'/').replace(/~0/g,'~'));
}
export const encodePointer=segments=>segments.map(s=>'/'+s.replace(/~/g,'~0').replace(/\//g,'~1')).join('');
function resolve(root,segments){
 let v=root;
 for(const s of segments){
  if(v instanceof JsonObject&&v.has(s))v=v.get(s);
  else if(Array.isArray(v)&&/^(0|[1-9][0-9]*)$/.test(s)&&Number(s)<v.length)v=v[Number(s)];
  else fail('INVALID_SOURCE_DATA','Selected JSON path was not found');
 }
 return v;
}
// 'records' | 'rows' | 'empty' | null (scalars or mixed kinds)
function arrayShape(a){
 if(!a.length)return 'empty';
 const objects=a[0] instanceof JsonObject,arrays=Array.isArray(a[0]);
 if(!objects&&!arrays)return null;
 for(let k=1;k<a.length;k++)if(objects?!(a[k] instanceof JsonObject):!Array.isArray(a[k]))return null;
 return objects?'records':'rows';
}
function isColumnar(o){
 if(!(o instanceof JsonObject)||!o.size||!o.values.every(Array.isArray))return false;
 if(o.size===1){const s=arrayShape(o.values[0]);if(s==='records'||s==='rows')return false;}
 return true;
}
function shapeAt(value,isRoot){
 if(Array.isArray(value)){
  const s=arrayShape(value);
  if(!s)fail('UNSUPPORTED_SOURCE','JSON array must contain only objects or only arrays');
  return s;
 }
 if(isRoot&&isColumnar(value))return 'columns';
 if(value instanceof JsonObject){
  if(!value.size)fail('UNSUPPORTED_SOURCE','Empty JSON object has no table');
  fail('UNSUPPORTED_SOURCE',isRoot?'JSON object is not a supported table; select a JSON path':'Selected JSON path is not a table array');
 }
 fail('UNSUPPORTED_SOURCE','JSON scalar is not a table');
}
function candidates(root){
 const out=[];let truncated=false;
 const add=(segments,value,isRoot)=>{
  let shape=null;
  if(Array.isArray(value))shape=arrayShape(value);
  else if(isRoot&&isColumnar(value))shape='columns';
  if(!shape)return;
  if(out.length>=MAX_CANDIDATES){truncated=true;return;}
  out.push(Object.freeze({path:encodePointer(segments),shape,length:shape==='columns'?value.values[0].length:value.length}));
 };
 add([],root,true);
 if(root instanceof JsonObject)root.keys.forEach((k,i)=>{
  const v=root.values[i];add([k],v,false);
  if(v instanceof JsonObject)v.keys.forEach((k2,j)=>add([k,k2],v.values[j],false));
 });
 return {candidates:Object.freeze(out),truncated};
}
const at=(r,c)=>'row '+(r+1)+', column '+(c+1);
// Builds a validated table plan: headers, width, rowCount and row(r) producing raw cells.
function tabulate(root,req,limits){
 const value=resolve(root,req.segments),isRoot=!req.segments.length,shape=shapeAt(value,isRoot);
 const {table:T,reader:R}=limits;let headers=null,width=0,rowCount=0,cellOf;
 if(shape==='empty'){}
 else if(shape==='records'){
  const index=new Map();headers=[];
  for(const o of value)for(const k of o.keys)if(!index.has(k)){
   if(headers.length>=T.columns)fail('DATASET_LIMIT','JSON records exceed the column limit');
   index.set(k,headers.length);headers.push(k);
  }
  if(!headers.length)fail('UNSUPPORTED_SOURCE','JSON records have no properties');
  width=headers.length;rowCount=value.length;
  cellOf=(r,emit)=>{const o=value[r];for(let k=0;k<o.keys.length;k++){const c=index.get(o.keys[k]);emit(c,o.values[k]);}};
 }else if(shape==='rows'){
  const first=req.hasHeaders?1:0;let max=0,min=Infinity;
  for(const a of value){if(a.length>max)max=a.length;if(a.length<min)min=a.length;}
  if(max!==min&&req.raggedRows!=='pad'){
   const w=value[0].length,bad=value.findIndex(a=>a.length!==w);
   fail('INVALID_SOURCE_DATA',(req.hasHeaders?(bad===0?'Header':'Data row '+bad):'Row '+(bad+1))+' has '+value[bad].length+' cells; expected '+w);
  }
  width=max;
  if(!width)fail('UNSUPPORTED_SOURCE','JSON rows have no cells');
  if(width>T.columns)fail('DATASET_LIMIT','JSON rows exceed the column limit');
  if(req.hasHeaders){
   headers=Array.from({length:width},(_,c)=>{
    const h=c<value[0].length?value[0][c]:null;
    if(h!==null&&typeof h!=='string')fail('INVALID_SOURCE_DATA','Header cell at column '+(c+1)+' must be text or null');
    if(h!==null&&h.length>R.maxKeyUnits)fail('DATASET_LIMIT','Header cell at column '+(c+1)+' exceeds the column name limit');
    return h;
   });
  }
  rowCount=value.length-first;
  cellOf=(r,emit)=>{const a=value[r+first];for(let c=0;c<a.length;c++)emit(c,a[c]);};
 }else{
  headers=value.keys.slice();width=headers.length;rowCount=value.values[0].length;
  if(width>T.columns)fail('DATASET_LIMIT','JSON columns exceed the column limit');
  const bad=value.values.findIndex(a=>a.length!==rowCount);
  if(bad>=0)fail('INVALID_SOURCE_DATA','Column '+(bad+1)+' has '+value.values[bad].length+' values; expected '+rowCount);
  cellOf=(r,emit)=>{for(let c=0;c<width;c++)emit(c,value.values[c][r]);};
 }
 if(rowCount>T.rows)fail('DATASET_LIMIT','JSON table exceeds the row limit');
 if(rowCount*width>T.cells)fail('DATASET_LIMIT','JSON table exceeds the cell limit');
 let textUnits=0;
 const row=r=>{
  const cells=new Array(width).fill(null);
  cellOf(r,(c,v)=>{
   if(v!==null&&typeof v==='object'){
    if(req.nested!=='json-text')fail('INVALID_SOURCE_DATA','Nested '+(Array.isArray(v)?'array':'object')+' at '+at(r,c));
    try{v=serializeJson(v,{maxUnits:R.maxStringUnits});}
    catch(e){if(e?.code==='DATASET_LIMIT')fail('DATASET_LIMIT','Nested value at '+at(r,c)+' exceeds the cell text limit');throw e;}
   }
   if(typeof v==='string'&&(textUnits+=v.length)>R.maxTotalStringUnits)fail('DATASET_LIMIT','JSON table exceeds the text limit');
   cells[c]=v;
  });
  return cells;
 };
 return {shape,path:encodePointer(req.segments),headers,width,rowCount,row};
}
async function readText(blob,{signal,onProgress},limits){
 if(typeof Blob!=='function'||!(blob instanceof Blob))fail('INVALID_SOURCE_DATA','JSON source must be a Blob');
 if(blob.size>limits.table.maxSourceBytes)fail('DATASET_LIMIT','JSON source exceeds the size limit');
 if(!blob.size)fail('INVALID_SOURCE_DATA','Empty JSON source');
 const size=blob.size,step=limits.table.sliceBytes,decoder=createUtf8Decoder(),parts=[];
 abortCheck(signal);
 for(let offset=0;offset<size;){
  const end=Math.min(size,offset+step),bytes=new Uint8Array(await blob.slice(offset,end).arrayBuffer());
  abortCheck(signal);
  if(bytes.length!==end-offset)fail('INVALID_SOURCE_DATA','JSON source changed while reading');
  const s=decoder.push(bytes);if(s)parts.push(s);
  offset=end;onProgress?.(offset);
  await yieldToEventLoop();abortCheck(signal);
 }
 parts.push(decoder.end());
 return parts.join('');
}
async function load(blob,request,ctx){
 const limits=limitsOf(ctx),req=requestOf(request);
 const text=await readText(blob,ctx||{},limits);
 const root=await parseJsonTextAsync(text,{limits:limits.reader,signal:ctx?.signal,onActivity:ctx?.onActivity});
 abortCheck(ctx?.signal);
 return {root,req,limits};
}
// discover(blob, options={path?,hasHeaders?,raggedRows?,nested?}, {signal,onProgress,limits})
// Validates the whole selected table (same policy as read). When the root is
// not a table and no path is given, previews.file is null, selectionRequired is
// true and candidates lists selectable paths.
export async function discover(blob,options={},ctx={}){
 const {root,req,limits}=await load(blob,options,ctx),signal=ctx?.signal;
 const {candidates:list,truncated}=candidates(root);
 const base={format:JSON_FORMAT,locations:Object.freeze([JSON_LOCATION]),candidates:list,candidatesTruncated:truncated};
 if(!req.segments.length&&!Array.isArray(root)&&!isColumnar(root)){
  if(root instanceof JsonObject&&root.size&&list.length)return {...base,previews:{[JSON_LOCATION.id]:null},selectionRequired:true,shape:null,path:null,rowCount:0,columnCount:0};
  shapeAt(root,true);
 }
 const t=tabulate(root,req,limits),rows=[];let cells=0,text=0;
 if(t.headers)for(const h of t.headers)if(h)text+=h.length;
 for(let r=0;r<t.rowCount;r++){
  const row=t.row(r);
  if(rows.length<PREVIEW_LIMITS.rows){
   const units=row.reduce((s,v)=>typeof v==='string'?s+v.length:s,0);
   if(cells+row.length<=PREVIEW_LIMITS.cells&&text+units<=PREVIEW_LIMITS.textUnits&&rows.length===r){rows.push(row);cells+=row.length;text+=units;}
  }
  if(r%ROW_YIELD===ROW_YIELD-1){try{ctx?.onActivity?.();}catch{}await yieldToEventLoop();abortCheck(signal);}
 }
 const preview={headers:t.headers,rows,rowCount:t.rowCount,columnCount:t.width,truncated:rows.length<t.rowCount};
 return {...base,previews:{[JSON_LOCATION.id]:preview},selectionRequired:false,shape:t.shape,path:t.path,rowCount:t.rowCount,columnCount:t.width};
}
// read(blob, request={path?,hasHeaders?,raggedRows?,nested?}, {signal,onProgress,onStart,onRow,limits})
// Awaits onStart({headers,columns}) once, then awaits every onRow(cells) before
// producing the next row, re-checking the signal after each await.
export async function read(blob,request={},ctx={}){
 const {root,req,limits}=await load(blob,request,ctx),signal=ctx?.signal;
 const t=tabulate(root,req,limits),{onStart,onRow}=ctx||{};
 if(onStart){await onStart({headers:t.headers?t.headers.slice():null,columns:t.width});abortCheck(signal);}
 for(let r=0;r<t.rowCount;r++){
  const cells=t.row(r);
  if(onRow){await onRow(cells);}
  abortCheck(signal);
  if(r%ROW_YIELD===ROW_YIELD-1){await yieldToEventLoop();abortCheck(signal);}
 }
 return {rows:t.rowCount,columns:t.width,headers:t.headers,shape:t.shape,path:t.path};
}
