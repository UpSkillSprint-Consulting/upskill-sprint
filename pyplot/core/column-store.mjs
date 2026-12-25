/* PyPlot columnar dataset storage (ADR-131-1, PERF-04).
 *
 * A dataset version is stored column by column in typed arrays:
 *   number : Float64Array; NaN marks a missing cell (cells are always finite,
 *            so NaN is never a value). Signed zero is preserved.
 *   flag   : Uint8Array; 0 missing, 1 false, 2 true (booleans and all-missing).
 *   text   : Uint32Array codes into a per-column dictionary; 0 missing.
 *   mixed  : Uint8Array tags (0 missing, 1 number, 2 text, 3 false, 4 true)
 *            plus Float64Array numbers and/or Uint32Array codes when present.
 * Each column is a list of segments covering consecutive rows. Columns built
 * from staged ingestion chunks keep the transferred chunk buffers as their
 * segments (no copy); columns built from rows have a single segment.
 * Column storage is immutable after construction and may be shared between
 * snapshots (metadata revisions, duplicates). Row identities are derived from
 * a per-dataset namespace and the row index; they are never materialised.
 *
 * The cell contract is unchanged: null, finite number, string or boolean.
 * Values are stored exactly as supplied; nothing is cast or inferred.
 */
import {DataError} from './dataset.mjs';
const fail=(code,message)=>{throw new DataError(code,message);};
const stores=new WeakSet();
const dictionarySizes=new WeakMap();
const MISSING=0,NUM=1,TEXT=2,FALSE=3,TRUE=4;

function checkCell(v){
 if(v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v)))return v;
 fail('INVALID_CELL','Cells must be null, finite numbers, strings or booleans');
}

// Column builder for row-wise input (registry rows API, duplicates of legacy
// input). Storage grows only for the value kinds actually present.
export function createColumnBuilder(n){
 const tags=new Uint8Array(n);let numbers=null,codes=null;const dictionary=[],index=new Map();
 let hasNum=false,hasText=false,hasBool=false,units=0;
 return {
  set(i,raw){
   const v=checkCell(raw);
   if(v===null)return 0;
   if(typeof v==='number'){(numbers??=new Float64Array(n))[i]=v;tags[i]=NUM;hasNum=true;return 0;}
   if(typeof v==='boolean'){tags[i]=v?TRUE:FALSE;hasBool=true;return 0;}
   let code=index.get(v);if(code===undefined){dictionary.push(v);code=dictionary.length;index.set(v,code);}
   (codes??=new Uint32Array(n))[i]=code;tags[i]=TEXT;hasText=true;units+=v.length;return v.length;
  },
  get stringUnits(){return units;},
  finish(){return finishColumn(n,tags,numbers,codes,dictionary,{hasNum,hasText,hasBool},units);}
 };
}
function finishColumn(n,tags,numbers,codes,dictionary,{hasNum,hasText,hasBool},units){
 const kinds=(hasNum?1:0)+(hasText?1:0)+(hasBool?1:0);
 let kind,seg;
 if(kinds===0||(kinds===1&&hasBool)){
  // Booleans (or all missing) in place: 3 -> 1 (false), 4 -> 2 (true).
  for(let i=0;i<n;i++)if(tags[i])tags[i]-=2;
  kind='flag';seg={values:tags};units=0;dictionary=null;
 }else if(kinds===1&&hasNum){for(let i=0;i<n;i++)if(tags[i]===MISSING)numbers[i]=NaN;kind='number';seg={values:numbers};units=0;dictionary=null;}
 else if(kinds===1&&hasText){kind='text';seg={codes};}
 else{kind='mixed';seg={tags,numbers,codes};}
 return makeColumn(kind,n,[{start:0,length:n,...seg}],dictionary,units);
}
function makeColumn(kind,length,segments,dictionary,stringUnits){
 for(const g of segments)Object.freeze(g);
 return Object.freeze({kind,length,segments:Object.freeze(segments),dictionary:dictionary?Object.freeze(dictionary):null,stringUnits,cursor:{k:0}});
}
// Segment holding row i (sequential access hits the cached segment).
function segmentOf(c,i){
 const s=c.segments;if(s.length===1)return s[0];
 let k=c.cursor.k,g=s[k];if(i>=g.start&&i<g.start+g.length)return g;
 let lo=0,hi=s.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(s[mid].start<=i)lo=mid;else hi=mid-1;}
 c.cursor.k=lo;return s[lo];
}

export function columnValue(c,i){
 if(c.overlay){
  if(c.overlay.has(i))return c.overlay.get(i);
  c=c.base;
 }
 const g=segmentOf(c,i),r=i-g.start;
 switch(c.kind){
  case 'number':{const v=g.values[r];return v!==v?null:v;}
  case 'flag':{const t=g.values[r];return t===0?null:t===2;}
  case 'text':{const k=g.codes[r];return k===0?null:c.dictionary[k-1];}
  default:{const t=g.tags[r];return t===MISSING?null:t===NUM?g.numbers[r]:t===TEXT?c.dictionary[g.codes[r]-1]:t===TRUE;}
 }
}
export function columnBytes(c){
 if(c.overlay){
  let bytes=columnBytes(c.base)+64*c.overlay.size;
  for(const value of c.overlay.values())if(typeof value==='string')bytes+=2*value.length;
  return bytes;
 }
 let b=0;for(const g of c.segments)for(const k of ['values','tags','numbers','codes'])if(g[k])b+=g[k].byteLength;
 if(c.dictionary)for(const x of c.dictionary)b+=2*x.length+16;
 return b;
}

// Deduplicate shared backing buffers, dictionaries and overlays across retained versions.
export function trackedStoreBytes(stores){
 const seen=new Set();
 let total=0;
 const charge=(part,bytes)=>{
  if(!seen.has(part)){seen.add(part);total+=bytes();}
 };
 const visit=column=>{
  if(seen.has(column))return;
  seen.add(column);
  if(column.overlay){
   charge(column.overlay,()=>{
    let bytes=64*column.overlay.size;
    for(const value of column.overlay.values())if(typeof value==='string')bytes+=2*value.length;
    return bytes;
   });
   visit(column.base);
   return;
  }
  for(const segment of column.segments){
   for(const key of ['values','tags','numbers','codes']){
    const buffer=segment[key]?.buffer;
    if(buffer)charge(buffer,()=>buffer.byteLength);
   }
  }
  if(column.dictionary)charge(column.dictionary,()=>{
   let bytes=dictionarySizes.get(column.dictionary);
   if(bytes===undefined){
    bytes=column.dictionary.reduce((size,value)=>size+2*value.length+16,0);
    dictionarySizes.set(column.dictionary,bytes);
   }
   return bytes;
  });
 };
 for(const store of stores){
  charge(store,()=>8*store.columns.length);
  for(const column of store.columns)visit(column);
 }
 return total;
}

// A frozen, branded store: the only way to create one is through this module,
// so a structured-cloned or forged object is never accepted by the registry.
function makeStore(columns,rowCount){
 let stringUnits=0,bytes=0;for(const c of columns){if(c.length!==rowCount)fail('ROW_WIDTH','Column length does not match row count');stringUnits+=c.stringUnits;bytes+=columnBytes(c);}
 const store=Object.freeze({rowCount,columns:Object.freeze(columns),stringUnits,bytes});
 stores.add(store);return store;
}
export function isColumnStore(s){return stores.has(s);}
export function storeFromColumnSelection(store,indices){
 if(!isColumnStore(store)||!Array.isArray(indices)||!indices.length||indices.some(index=>
   !Number.isSafeInteger(index)||index<0||index>=store.columns.length))fail('INVALID_COLUMNS','Choose existing immutable columns');
 return makeStore(indices.map(index=>store.columns[index]),store.rowCount);
}

export function storeWithColumnOrder(store, order){
 const blank=order.includes(-1)?createColumnBuilder(store.rowCount).finish():null;
 return makeStore(order.map(index=>index===-1?blank:store.columns[index]),store.rowCount);
}

// Puts new columns in place of old ones. The other columns stay shared.
export function storeWithColumns(store,indices,changed){
 if(!isColumnStore(changed)||changed.columns.length!==indices.length)fail('INVALID_COLUMNS','Choose existing immutable columns');
 const columns=store.columns.slice();
 indices.forEach((index,i)=>{columns[index]=changed.columns[i];});
 return makeStore(columns,store.rowCount);
}

// A sparse immutable edit never copies the base column or chains lookups.
// The registry caps versions and accounts for each retained map and value.
export function storeWithCells(store,edits){
 const columns=store.columns.slice(),changed=new Map();
 let entries=0,stringUnits=0;
 const stringLength=value=>typeof value==='string'?value.length:0;
 for(const {row,column,value} of edits){
  const old=store.columns[column];
  if(!changed.has(column))changed.set(column,{base:old.base??old,overlay:new Map(old.overlay),length:old.length,stringUnits:old.stringUnits});
  const next=changed.get(column),units=stringLength(value);
  next.stringUnits+=units-stringLength(columnValue(old,row));
  stringUnits+=units;
  next.overlay.set(row,checkCell(value));
 }
 for(const [column,next] of changed){
  entries+=next.overlay.size;
  columns[column]=Object.freeze(next);
 }
 return {store:makeStore(columns,store.rowCount),entries,stringUnits};
}

// Row-wise input (validated cells) -> store. Cooperative variant yields.
export function storeFromRows(rows,width,{maxStringUnits=Infinity}={}){
 const n=rows.length,builders=Array.from({length:width},()=>createColumnBuilder(n));let units=0;
 for(let i=0;i<n;i++)units=addRow(builders,rows[i],i,width,units,maxStringUnits);
 return makeStore(builders.map(b=>b.finish()),n);
}
export async function storeFromRowsCooperatively(rows,width,{maxStringUnits=Infinity,signal,onProgress,yieldTask,checkAbort}={}){
 const n=rows.length,builders=Array.from({length:width},()=>createColumnBuilder(n));let units=0,cells=0;
 for(let i=0;i<n;i++){
  units=addRow(builders,rows[i],i,width,units,maxStringUnits);cells+=width;
  if(cells>=8192){cells=0;onProgress?.(i+1,n);await yieldTask();checkAbort(signal);}
 }
 return makeStore(builders.map(b=>b.finish()),n);
}

export async function storeFromComputedRows(rowCount,width,read,{maxStringUnits,checkpoint}){
 const builders=Array.from({length:width},()=>createColumnBuilder(rowCount));
 let units=0,cells=0;
 for(let row=0;row<rowCount;row++){
  units=addRow(builders,read(row),row,width,units,maxStringUnits);
  cells+=width;
  if(cells>=8192){cells=0;await checkpoint(row+1);}
 }
 const columns=[];
 for(const builder of builders){
  columns.push(builder.finish());
  if(columns.length%16===0)await checkpoint(rowCount);
 }
 return makeStore(columns,rowCount);
}
function addRow(builders,values,i,width,units,max){
 if(!Array.isArray(values)||values.length!==width)fail('ROW_WIDTH','Row '+(i+1)+' does not match column count');
 for(let j=0;j<width;j++){units+=builders[j].set(i,values[j]);if(units>max)fail('DATASET_LIMIT','Dataset text exceeds configured string budget');}
 return units;
}

/* Staged ingestion chunks -> store, without a row representation and without
 * copying cell data (PERF-04). The workspace worker exclusively owns the
 * transferred chunk buffers, so they become the column segments: numeric
 * columns convert missing cells to NaN in place and drop the validity array,
 * mixed columns that hold one kind of value are compacted in place.
 * Chunks were validated at the trust boundary (validateBatch); every value is
 * re-checked here because the registry does not rely on another module's
 * validation. `chunks` must be an array the caller owns; entries are cleared. */
export async function storeFromChunks(chunks,encodings,{maxStringUnits=Infinity,signal,onProgress,yieldTask,checkAbort}={}){
 if(!Array.isArray(chunks))fail('INVALID_DATASET','Expected staged chunks');
 const NUMERIC=new Set(['number','integer','date','time','datetime','duration']);
 const family=e=>e==='boolean'?'flag':e==='text'?'text':e==='mixed'?'mixed':NUMERIC.has(e)?'number':fail('INVALID_DATASET','Unsupported staged encoding');
 const width=encodings.length,kinds=encodings.map(family);let n=0;
 for(const c of chunks){if(!c||!Number.isSafeInteger(c.rowCount)||c.rowCount<0||!Array.isArray(c.columns)||c.columns.length!==width)fail('INVALID_DATASET','Invalid staged chunk');n+=c.rowCount;}
 const segs=kinds.map(()=>[]),dicts=kinds.map(k=>k==='text'||k==='mixed'?[]:null),has=new Array(width).fill(0),stringUnits=new Array(width).fill(0);
 const bad=()=>fail('INVALID_DATASET','Staged chunk does not match its declared encoding');
 let offset=0,units=0;
 for(let k=0;k<chunks.length;k++){
  const chunk=chunks[k],rows=chunk.rowCount;
  for(let j=0;j<width;j++){
   const c=chunk.columns[j],kind=kinds[j];
   if(c?.kind!==encodings[j])bad();
   if(kind==='number'){
    if(!(c.values instanceof Float64Array)||!(c.valid instanceof Uint8Array)||c.values.length!==rows||c.valid.length!==rows)bad();
    const v=c.values,ok=c.valid;
    for(let r=0;r<rows;r++){const f=ok[r];if(f===1){if(!Number.isFinite(v[r]))bad();}else if(f===0)v[r]=NaN;else bad();}
    segs[j].push({start:offset,length:rows,values:v});
   }else if(kind==='flag'){
    if(!(c.values instanceof Uint8Array)||c.values.length!==rows)bad();
    for(let r=0;r<rows;r++)if(c.values[r]>2)bad();
    segs[j].push({start:offset,length:rows,values:c.values});
   }else{
    if(!Array.isArray(c.dictionary)||!(c.codes instanceof Uint32Array)||c.codes.length!==rows)bad();
    const dict=dicts[j];for(const x of c.dictionary){if(typeof x!=='string')bad();dict.push(x);}
    const limit=dict.length,codes=c.codes;
    if(kind==='text'){
     for(let r=0;r<rows;r++){const code=codes[r];if(code>limit)bad();if(code)stringUnits[j]+=dict[code-1].length;}
     segs[j].push({start:offset,length:rows,codes});
    }else{
     if(!(c.tags instanceof Uint8Array)||!(c.numbers instanceof Float64Array)||c.tags.length!==rows||c.numbers.length!==rows)bad();
     const tags=c.tags,nums=c.numbers;
     for(let r=0;r<rows;r++){
      const t=tags[r];
      if(t===NUM){if(!Number.isFinite(nums[r]))bad();has[j]|=1;}
      else if(t===TEXT){const code=codes[r];if(code<1||code>limit)bad();stringUnits[j]+=dict[code-1].length;has[j]|=2;}
      else if(t===FALSE||t===TRUE)has[j]|=4;
      else if(t!==MISSING)bad();
     }
     segs[j].push({start:offset,length:rows,tags,numbers:nums,codes});
    }
   }
  }
  units=stringUnits.reduce((a,b)=>a+b,0);
  if(units>maxStringUnits)fail('DATASET_LIMIT','Dataset text exceeds configured string budget');
  offset+=rows;chunks[k]=null;
  onProgress?.(offset,n);
  if(yieldTask){await yieldTask();checkAbort?.(signal);}
 }
 // Keep the transferred arrays as segments for every shape. In particular,
 // wide data has many short arrays: merging those arrays allocated a second
 // full cell store during registration and left the browser allocator at a
 // substantially higher high-water mark after deletion. Sequential reads use
 // the segment cursor and random reads use binary search, so the extra segment
 // boundaries do not require a duplicate cell representation.
 const columns=kinds.map((kind,j)=>{
  if(kind!=='mixed')return makeColumn(kind,n,segs[j],kind==='text'?dicts[j]:null,stringUnits[j]);
  // Compact a mixed column whose values turned out to be of one kind, in place.
  const h=has[j],list=segs[j];
  if(h===0||h===4)return makeColumn('flag',n,list.map(g=>{for(let r=0;r<g.length;r++)if(g.tags[r])g.tags[r]-=2;return {start:g.start,length:g.length,values:g.tags};}),null,0);
  if(h===1)return makeColumn('number',n,list.map(g=>{for(let r=0;r<g.length;r++)if(g.tags[r]===MISSING)g.numbers[r]=NaN;return {start:g.start,length:g.length,values:g.numbers};}),null,0);
  if(h===2)return makeColumn('text',n,list.map(g=>({start:g.start,length:g.length,codes:g.codes})),dicts[j],stringUnits[j]);
  // Mixed: keep only the arrays that carry values.
  return makeColumn('mixed',n,list.map(g=>({start:g.start,length:g.length,tags:g.tags,numbers:h&1?g.numbers:null,codes:h&2?g.codes:null})),dicts[j],stringUnits[j]);
 });
 return makeStore(columns,n);
}

/* Lazy, bounded row view over a store (compatibility layer, A6). Indexing
 * builds one frozen row object on demand; nothing is cached, so iterating the
 * view never retains a row representation of the dataset. Bulk helpers exist
 * for small datasets and tests; internal consumers use column access. */
export function createRowsView(store,rowId){
 const n=store.rowCount,cols=store.columns;
 const row=i=>Object.freeze({id:rowId(i),values:Object.freeze(cols.map(c=>columnValue(c,i)))});
 const methods={
  at(i){i=Math.trunc(i);if(i<0)i+=n;return i>=0&&i<n?row(i):undefined;},
  slice(start=0,end=n){const s=clamp(start,n),e=clamp(end,n),out=[];for(let i=s;i<e;i++)out.push(row(i));return out;},
  map(fn,self){const out=new Array(n);for(let i=0;i<n;i++)out[i]=fn.call(self,row(i),i);return out;},
  forEach(fn,self){for(let i=0;i<n;i++)fn.call(self,row(i),i);},
  some(fn,self){for(let i=0;i<n;i++)if(fn.call(self,row(i),i))return true;return false;},
  every(fn,self){for(let i=0;i<n;i++)if(!fn.call(self,row(i),i))return false;return true;},
  filter(fn,self){const out=[];for(let i=0;i<n;i++){const r=row(i);if(fn.call(self,r,i))out.push(r);}return out;},
  *[Symbol.iterator](){for(let i=0;i<n;i++)yield row(i);},
  toJSON(){return {rowCount:n};}
 };
 const target=Object.create(null);
 return new Proxy(target,{
  get(_,key){
   if(key==='length')return n;
   if(typeof key==='string'){const i=Number(key);if(Number.isSafeInteger(i)&&i>=0&&String(i)===key)return i<n?row(i):undefined;}
   return Object.hasOwn(methods,key)?methods[key]:undefined;
  },
  has(_,key){if(key==='length'||Object.hasOwn(methods,key))return true;const i=Number(key);return typeof key==='string'&&Number.isSafeInteger(i)&&i>=0&&i<n&&String(i)===key;},
  set(){return false;},defineProperty(){return false;},deleteProperty(){return false;},
  ownKeys(){return [];},getOwnPropertyDescriptor(){return undefined;},
  setPrototypeOf(){return false;},preventExtensions(){return false;}
 });
}
const clamp=(v,n)=>{v=Math.trunc(v)||0;return v<0?Math.max(0,n+v):Math.min(v,n);};

// Workspace manifests reference each immutable column and store once.
export function workspaceColumnGraph(){
 const stores=[],columns=[],storeIds=new Map(),columnIds=new Map();
 const addColumn=column=>{
  if(columnIds.has(column))return columnIds.get(column);
  const entry=column.overlay?{kind:'overlay',length:column.length,base:addColumn(column.base),edits:[...column.overlay]}:
   {kind:column.kind,length:column.length,segments:column.segments,dictionary:column.dictionary};
  const index=columns.push(entry)-1;
  columnIds.set(column,index);return index;
 };
 return {stores,columns,addStore(store){
  if(storeIds.has(store))return storeIds.get(store);
  const index=stores.push({rowCount:store.rowCount,columns:store.columns.map(addColumn)})-1;
  storeIds.set(store,index);return index;
 }};
}

export async function restoreWorkspaceColumns(graph,{limits,checkpoint}){
 const invalid=()=>fail('INVALID_WORKSPACE_PAYLOAD','Invalid persisted column storage');
 const keys=(value,allowed)=>value&&Object.getPrototypeOf(value)===Object.prototype&&
  Object.keys(value).every(key=>allowed.includes(key));
 const count=(value,max)=>Number.isSafeInteger(value)&&value>=0&&value<=max;
 const index=(value,size)=>count(value,size-1);
 if(!keys(graph,['stores','columns'])||!Array.isArray(graph.columns)||!Array.isArray(graph.stores)||
    graph.columns.length>200000||graph.stores.length>3200)invalid();
 const columns=[];
 let work=0;
 for(const entry of graph.columns){
  if(!entry||!count(entry.length,limits.rows))invalid();
  const n=entry.length;
  if(entry.kind==='overlay'){
   if(!keys(entry,['kind','length','base','edits'])||!index(entry.base,columns.length)||!Array.isArray(entry.edits)||
      entry.edits.length>n)invalid();
   const base=columns[entry.base],overlay=new Map();
   if(base.overlay||base.length!==n)invalid();
   let units=base.stringUnits;
   for(const edit of entry.edits){
    if(!Array.isArray(edit)||edit.length!==2||!index(edit[0],n)||overlay.has(edit[0]))invalid();
    const [row,value]=edit;checkCell(value);
    const prior=columnValue(base,row);
    units+=(typeof value==='string'?value.length:0)-(typeof prior==='string'?prior.length:0);
    overlay.set(row,value);
    if((++work&4095)===0)await checkpoint();
   }
   if(units>limits.stringUnits)invalid();
   columns.push(Object.freeze({base,overlay,length:n,stringUnits:units}));
   continue;
  }
  if(!keys(entry,['kind','length','segments','dictionary'])||!['number','flag','text','mixed'].includes(entry.kind)||
     !Array.isArray(entry.segments)||entry.segments.length>Math.max(1,n))invalid();
  const dictionary=entry.dictionary;
  if((entry.kind==='text'||entry.kind==='mixed')?!Array.isArray(dictionary)||dictionary.length>n:dictionary!==null)invalid();
  let dictionaryUnits=0;
  for(const text of dictionary??[]){
   if(typeof text!=='string')invalid();
   dictionaryUnits+=text.length;
   if(dictionaryUnits>limits.stringUnits)invalid();
  }
  let start=0,units=0;
  const segments=[];
  const typed=(a,type,size)=>a instanceof type&&a.length===size;
  for(const group of entry.segments){
   if(!keys(group,['start','length','values','tags','numbers','codes'])||group.start!==start||
      !count(group.length,n-start)||(group.length===0&&n!==0))invalid();
   const size=group.length,{values,tags,numbers,codes}=group;
   if(entry.kind==='number'&&!typed(values,Float64Array,size)||entry.kind==='flag'&&!typed(values,Uint8Array,size)||
      entry.kind==='text'&&!typed(codes,Uint32Array,size)||entry.kind==='mixed'&&(
       !typed(tags,Uint8Array,size)||numbers!=null&&!typed(numbers,Float64Array,size)||codes!=null&&!typed(codes,Uint32Array,size)))invalid();
   if(entry.kind==='mixed'&&Object.hasOwn(group,'values')||
      ['number','flag'].includes(entry.kind)&&['tags','numbers','codes'].some(key=>Object.hasOwn(group,key))||
      entry.kind==='text'&&['values','tags','numbers'].some(key=>Object.hasOwn(group,key)))invalid();
   for(let row=0;row<size;row++){
    if(entry.kind==='number'&&!Number.isNaN(values[row])&&!Number.isFinite(values[row])||
       entry.kind==='flag'&&values[row]>2||entry.kind==='mixed'&&tags[row]>4)invalid();
    if(entry.kind==='mixed'&&tags[row]===NUM&&!Number.isFinite(numbers?.[row]))invalid();
    if(entry.kind==='text'||entry.kind==='mixed'&&tags[row]===TEXT){
     const code=codes?.[row];
     if(!count(code,dictionary.length)||entry.kind==='mixed'&&code===0)invalid();
     if(code)units+=dictionary[code-1].length;
    }
    if(units>limits.stringUnits)invalid();
    if((++work&4095)===0)await checkpoint();
   }
   segments.push({...group});start+=size;
  }
  if(start!==n)invalid();
  columns.push(makeColumn(entry.kind,n,segments,dictionary,units));
 }
 const storeList=[];
 for(const item of graph.stores){
  if(!keys(item,['rowCount','columns'])||!count(item.rowCount,limits.rows)||!Array.isArray(item.columns)||
     !item.columns.length||item.columns.length>limits.columns||item.columns.length*item.rowCount>limits.cells||
     item.columns.some(c=>!index(c,columns.length)))invalid();
  const store=makeStore(item.columns.map(i=>columns[i]),item.rowCount);
  if(store.stringUnits>limits.stringUnits)invalid();
  storeList.push(store);await checkpoint();
 }
 return storeList;
}
