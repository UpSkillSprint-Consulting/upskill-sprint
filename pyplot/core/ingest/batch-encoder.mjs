// Encodes typed rows into protocol v1 columnar batches (ingestion-protocol.mjs).
// Column encodings are fixed by the declared configuration for the whole task,
// so every batch has the same schema. Mixed tags: 0 missing, 1 number, 2 text,
// 3 false, 4 true. Dictionaries are task-scoped: each batch carries only values
// first seen in that batch, and codes index the cumulative per-column list.
import {DataError,DEFAULT_LIMITS} from '../dataset.mjs';
import {TEMPORAL_TYPES} from '../temporal.mjs';

const NUMERIC=new Set(['number','integer',...TEMPORAL_TYPES]);
export function createBatchEncoder({encodings,maxBatchBytes,maxRows=8192}){
 if(!Array.isArray(encodings)||!encodings.length||encodings.length>DEFAULT_LIMITS.columns)throw new DataError('INVALID_INGESTION_PROTOCOL','Invalid batch encodings');
 for(const e of encodings)if(!NUMERIC.has(e)&&!['text','boolean','mixed'].includes(e))throw new DataError('INVALID_INGESTION_PROTOCOL','Unsupported batch encoding');
 if(!Number.isSafeInteger(maxBatchBytes)||maxBatchBytes<64||!Number.isSafeInteger(maxRows)||maxRows<1)throw new DataError('INVALID_INGESTION_PROTOCOL','Invalid batch budget');
 const width=encodings.length;
 // Fixed per-row cost of each encoding in bytes (strings charged separately).
 const fixed=encodings.reduce((n,e)=>n+(NUMERIC.has(e)?9:e==='boolean'?1:e==='text'?4:13),0);
 if(fixed>maxBatchBytes)throw new DataError('DATASET_LIMIT','A single row exceeds the batch byte budget');
 let rows=[],bytes=0,dicts=encodings.map(()=>new Map());
 // Task-wide value -> code maps; `dicts` holds values new in the open batch.
 const global=encodings.map(()=>new Map());
 const stringCost=s=>4+2*s.length;
 function rowCost(row){
  // Dictionaries are per column and each column appears once per row, so a
  // new value is charged exactly once here (V-12: no cross-column scan).
  let extra=0;
  for(let j=0;j<width;j++){const v=row[j];if(typeof v==='string'&&(encodings[j]==='text'||encodings[j]==='mixed')&&!dicts[j].has(v)&&!global[j].has(v))extra+=stringCost(v);}
  return fixed+extra;
 }
 function build(){
  const n=rows.length;
  // Pack homogeneous numeric arrays into two batch-owned buffers. Wide files
  // otherwise create thousands of ArrayBuffers per batch, which needlessly
  // amplifies browser allocator metadata and transfer bookkeeping. Each
  // column still receives a disjoint view and the protocol validates complete,
  // non-overlapping ownership before transferring either backing buffer.
  const numeric=encodings.reduce((a,e,j)=>(NUMERIC.has(e)&&a.push(j),a),[]);
  const numericSlot=new Map(numeric.map((j,k)=>[j,k]));
  const numericValues=new Float64Array(n*numeric.length),numericValid=new Uint8Array(n*numeric.length);
  const columns=encodings.map((e,j)=>{
   if(NUMERIC.has(e)){
    const k=numericSlot.get(j),values=numericValues.subarray(k*n,(k+1)*n),valid=numericValid.subarray(k*n,(k+1)*n);
    for(let i=0;i<n;i++){const v=rows[i][j];if(v!==null){values[i]=v;valid[i]=1;}}
    return {kind:e,values,valid};
   }
   if(e==='boolean'){const values=new Uint8Array(n);for(let i=0;i<n;i++){const v=rows[i][j];values[i]=v===null?0:v?2:1;}return {kind:'boolean',values};}
   const dict=global[j],dictionary=[];
   const code=s=>{let c=dict.get(s);if(c===undefined){dictionary.push(s);c=dict.size+1;dict.set(s,c);}return c;};
   if(e==='text'){const codes=new Uint32Array(n);for(let i=0;i<n;i++){const v=rows[i][j];codes[i]=v===null?0:code(v);}return {kind:'text',codes,dictionary};}
   const tags=new Uint8Array(n),numbers=new Float64Array(n),codes=new Uint32Array(n);
   for(let i=0;i<n;i++){const v=rows[i][j];
    if(v===null)tags[i]=0;else if(typeof v==='number'){tags[i]=1;numbers[i]=v;}else if(typeof v==='string'){tags[i]=2;codes[i]=code(v);}else{tags[i]=v?4:3;}
   }
   return {kind:'mixed',tags,numbers,codes,dictionary};
  });
  const batch={rowCount:n,columns};
  rows=[];bytes=0;dicts=encodings.map(()=>new Map());
  return batch;
 }
 return Object.freeze({
  // Returns a completed batch when adding this row would exceed the budget.
  push(row){
   if(!Array.isArray(row)||row.length!==width)throw new DataError('INVALID_SOURCE_DATA','Row width does not match encodings');
   let cost=rowCost(row);
   let flushed=null;
   if(rows.length&&(bytes+cost>maxBatchBytes||rows.length>=maxRows)){flushed=build();cost=rowCost(row);}
   if(cost>maxBatchBytes)throw new DataError('DATASET_LIMIT','A single row exceeds the batch byte budget');
   for(let j=0;j<width;j++){const v=row[j];if(typeof v==='string'&&(encodings[j]==='text'||encodings[j]==='mixed'))dicts[j].set(v,true);}
   rows.push(row);bytes+=cost;
   return flushed;
  },
  flush(){return rows.length?build():null;},
  get pendingRows(){return rows.length;}
 });
}
