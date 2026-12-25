// Dedicated per-task ingestion child (fixed module URL). Selects an allowlisted
// adapter by format, parses only the verified Blob supplied by the parent, and
// streams typed columnar batches under ACK backpressure. It has no registry,
// network, DOM or storage access and never evaluates formulas or scripts.
import {DataError} from './dataset.mjs';
import {headerMatches} from './ingest/headers.mjs';
import {createReshape} from './ingest/reshape.mjs';
import {normalizeTaskIdentity,normalizeIngestionRequest,normalizeIngestionFailure} from './ingestion-protocol.mjs';
import {createBatchSender} from './ingestion-sender.mjs';
import {createTyping} from './ingest/typing.mjs';
import {createBatchEncoder} from './ingest/batch-encoder.mjs';
import {runAdapter} from './ingest/adapters.mjs';

let started=false;const controller=new AbortController();
const post=(m,t)=>self.postMessage(m,t);
self.addEventListener('message',({data:m})=>{
 if(m?.kind==='cancel'){controller.abort();return;}
 if(m?.kind!=='prepare'||started)return;
 started=true;run(m);
});
// Previews are display aids: cells are cut to 4,096 characters and rows are
// dropped once a preview reaches 100,000 text units (parent enforces the same).
function boundPreviews(d){
 if(!d||!d.previews)return d;
 const previews={};
 for(const [k,p] of Object.entries(d.previews)){
  if(!p){previews[k]=p;continue;}
  let units=0,truncated=!!p.truncated;const rows=[];
  const cut=v=>typeof v==='string'&&v.length>4096?(truncated=true,v.slice(0,4096)):v;
  const headers=Array.isArray(p.headers)?p.headers.map(cut):p.headers;
  for(const h of headers??[])if(typeof h==='string')units+=h.length;
  for(const r of p.rows??[]){const row=r.map(cut);const u=row.reduce((n,v)=>n+(typeof v==='string'?v.length:0),0);if(units+u>100000){truncated=true;break;}units+=u;rows.push(row);}
  previews[k]={...p,headers,rows,truncated};
 }
 return {...d,previews};
}
async function run(m){
 let identity;
 try{identity=normalizeTaskIdentity({requestId:m.requestId,epoch:m.epoch,taskId:m.taskId});}catch{self.close();return;}
 const message=(kind,fields)=>({protocol:1,kind,...identity,...fields});
 try{
  const keys=Object.keys(m).sort().join(',');
  if(keys!=='batchBytes,epoch,kind,protocol,request,requestId,sha256,source,taskId'||m.protocol!==1||!(m.source instanceof Blob)||typeof m.sha256!=='string'||!Number.isSafeInteger(m.batchBytes)||m.batchBytes<64)throw new DataError('INVALID_INGESTION_PROTOCOL','Invalid preparation message');
  const request=normalizeIngestionRequest(m.request),blob=m.source,total=blob.size,signal=controller.signal;
  let reported=0;
  const onProgress=bytes=>{const n=Math.min(total,Math.floor(bytes));if(Number.isSafeInteger(n)&&n>reported){reported=n;post(message('progress',{completed:n,total}));}};
  const finishProgress=()=>{if(reported<total){reported=total;post(message('progress',{completed:total,total}));}};
  // V-10: liveness after the last source byte. Raised only from real work
  // callbacks (parser slices, rows); strictly increasing; at most 5 per second.
  // The parent still enforces the absolute task deadline.
  let work=0,lastActivity=0;
  const onActivity=()=>{work++;const now=performance.now();if(now-lastActivity>=200){lastActivity=now;post(message('activity',{units:work}));}};
  const options={...request.options,format:request.format};
  if(request.mode==='discover'){
   const discovery=boundPreviews(await runAdapter(request.format,'discover',blob,options,{signal,onProgress,onActivity}));
   finishProgress();post(message('discovery',{discovery}));return;
  }
  if(request.mode==='preview'){
   // Bounded preview of one explicitly selected location (e.g. a typed cell
   // range): read until 50 rows or 10,000 cells, then stop the adapter.
   const rows=[];let headers=null,columns=0,cells=0;const stop=new AbortController();
   const relay=()=>stop.abort();signal.addEventListener('abort',relay,{once:true});
   const STOP=new DataError('ABORTED','preview complete');
   try{await runAdapter(request.format,'read',blob,{...options,hasHeaders:false},{signal:stop.signal,onProgress,onStart:s=>{headers=null;columns=s.columns;},onRow:r=>{rows.push(r);cells+=r.length;if(rows.length>=51||cells>=10000){throw STOP;}}});}
   catch(e){if(e!==STOP&&!(stop.signal.aborted&&!signal.aborted&&e?.code==='ABORTED'))throw e;}
   finally{signal.removeEventListener('abort',relay);}
   if(signal.aborted)throw new DataError('ABORTED','Preview cancelled');
   const id=request.options.location?.id??'location';
   finishProgress();post(message('discovery',{discovery:boundPreviews({format:request.format,locations:[],previews:{[id]:{headers,rows:rows.slice(0,50),rowCount:null,columnCount:columns,truncated:rows.length>50}},details:{}})}));return;
  }
  const spec=request.import,width=spec.columns.length;
  let typing=null,encoder=null,sender=null,rows=0;
  const sourceRows=new Map();
  const onStart=({headers,columns,dateSystem='1900'})=>{
   if(columns!==width)throw new DataError('INVALID_CONFIGURATION','Selected data has '+columns+' columns; configuration expects '+width);
   for(let j=0;j<width;j++)if(!headerMatches(spec.headers[j],headers?.[j],spec.reshape?.columns[j]??j))throw new DataError('INVALID_CONFIGURATION','Column '+(j+1)+' header changed since preview');
   typing=createTyping({columns:spec.columns},{parser:spec.parser,dateSystem});
   if(request.mode==='import'){
    encoder=createBatchEncoder({encodings:typing.columns.map(c=>c.encoding),maxBatchBytes:m.batchBytes});
    sender=createBatchSender({identity,port:self,width,maxBatchBytes:m.batchBytes,signal,dictionaryScope:'task'});
   }
  };
  const onRow=async (cells,sourceRow)=>{
   if(!typing)throw new DataError('INVALID_SOURCE_DATA','Adapter emitted rows before start');
   rows++;onActivity();const invalid=typing.invalidCount,typed=typing.row(cells,rows);
   if(sourceRow&&typing.invalidCount>invalid&&sourceRows.size<20)sourceRows.set(rows,sourceRow+(options.skipRows??0));
   if(request.mode!=='import')return;
   if(typing.invalidCount){const e=typing.report().examples[0];throw new DataError('INVALID_SOURCE_DATA','Row '+(sourceRows.get(e.row)??e.row)+', column "'+e.columnName.slice(0,64)+'": '+e.reason+'. Fix the source, add a missing-value token or change the column type.');}
   const batch=encoder.push(typed);
   if(batch)await sender.send(batch.columns,batch.rowCount);
  };
  const reshape=spec.reshape?createReshape(spec.reshape,spec.columns.map(column=>column.type),{onStart,onRow}):{start:onStart,row:onRow};
  await runAdapter(request.format,'read',blob,options,{signal,onProgress,onStart:reshape.start,onRow:reshape.row,onActivity});
  if(!typing)throw new DataError('INVALID_SOURCE_DATA','No data found in the selected location');
  if(request.mode==='validate'){
   // Column names are known to the parent; send counts only (bounded for 2,000 columns).
   const r=typing.report();
   finishProgress();post(message('report',{report:{rows,invalid:r.invalid,columns:r.columns.map(({name:_n,...counts})=>counts),examples:r.examples.map(e=>({row:e.row,column:e.column,reason:e.reason,...(sourceRows.has(e.row)?{sourceRow:sourceRows.get(e.row)}:{})}))}}));return;
  }
  const last=encoder.flush();if(last)await sender.send(last.columns,last.rowCount);
  if(!rows)throw new DataError('INVALID_SOURCE_DATA','The selected location contains no data rows');
  finishProgress();
  const terminal=sender.finish();
  post(message('result',{...terminal,rows,sha256:m.sha256}));
 }catch(e){
  const failure=normalizeIngestionFailure(e),code=failure.code,text=failure.message;
  // ABORTED/TIMEOUT are reported by the parent; anything else maps to an allowed code.
  // XS-13: never cut a surrogate pair in half when truncating.
  let m=text.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,300);if(/[\ud800-\udbff]$/.test(m))m=m.slice(0,-1);
  post(message('failure',{code,message:m}));
 }
}
