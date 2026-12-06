import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
import {normalizeTaskIdentity,validateBatch,validateProgress,validateResult,makeTaskMessage,createDictionaryState} from './ingestion-protocol.mjs';
const fail=m=>{throw new DataError('INVALID_INGESTION_PROTOCOL',m);};
// Receiver-only state machine. Not a registration API or authorization boundary.
// Caller must own the received buffers and discard this instance on revocation.
export function createIngestionStage({identity,width,total,limits,expectedSha256,authorize,dictionaryScope='batch'}={}){
 const task=normalizeTaskIdentity(identity);
 if(!limits||typeof authorize!=='function'||typeof expectedSha256!=='string'||!/^[a-f0-9]{64}$/.test(expectedSha256)||!Number.isSafeInteger(width)||width<1||width>DEFAULT_LIMITS.columns||!Number.isSafeInteger(total)||total<1)fail('Invalid staging configuration');
 const caps={};for(const k of ['rows','cells','stringUnits','metadataUnits','bytes','batchBytes']){const v=limits[k];if(!Number.isSafeInteger(v)||v<1||(['rows','cells','stringUnits','metadataUnits'].includes(k)&&v>DEFAULT_LIMITS[k]))fail('Invalid staging limit');caps[k]=v;}
 const values={numeric:0,boolean:0,text:0,mixed:0,missing:0};
 if(!['batch','task'].includes(dictionaryScope))fail('Invalid staging configuration');
 const dicts=dictionaryScope==='task'?createDictionaryState(width):null;
 let state='open',pending=null,progress=0,sequence=0,rows=0,cells=0,stringUnits=0,metadataUnits=0,bytes=0;const chunks=[];let schema=null;
 function discard(){state='discarded';pending=null;chunks.length=0;}
 function guard(fn){try{if(state!=='open'||authorize(task)!==true)fail('Stage unavailable');return fn();}catch(e){discard();throw e;}}
 return Object.freeze({
  receive(message){return guard(()=>{
   if(message?.kind==='progress'){progress=validateProgress(message,task,total,progress);return null;}
   if(message?.kind==='batch'){if(pending!==null)fail('Unacknowledged batch');const b=validateBatch(message,task,{width,maxBatchBytes:caps.batchBytes,maxRows:caps.rows,...(dicts?{dictionaries:dicts.state}:{})});if(b.sequence!==sequence+1||rows+b.rows>caps.rows||cells+b.cells>caps.cells||stringUnits+b.stringUnits>caps.stringUnits||bytes+b.bytes>caps.bytes||metadataUnits+b.metadataUnits>caps.metadataUnits)fail('Batch sequence or cumulative budget violation');
    const kinds=message.columns.map(c=>c.kind);if(schema&&kinds.some((k,i)=>k!==schema[i]))fail('Column encoding changed');schema??=Object.freeze(kinds);
    // Freeze dictionary/container metadata; buffers are privately owned by receiver.
    const transfers=b.transfer;
    // Take exclusive ownership, even if the caller retains the original message.
    // Transfer detaches the original buffers; no second full batch copy.
    const moved=structuredClone(message.columns,{transfer:transfers});
    const columns=Object.freeze(moved.map(c=>Object.freeze(['text','mixed'].includes(c.kind)?{...c,dictionary:Object.freeze(c.dictionary)}:c)));
    chunks.push(Object.freeze({rowCount:b.rows,columns}));for(const k of Object.keys(values))values[k]+=b.values[k];dicts?.apply(b.additions);sequence=b.sequence;rows+=b.rows;cells+=b.cells;stringUnits+=b.stringUnits;metadataUnits+=b.metadataUnits;bytes+=b.bytes;pending=sequence;return makeTaskMessage(task,'ack',{sequence});
   }
   if(message?.kind==='result'){if(pending!==null||progress!==total)fail('Incomplete task');const r=validateResult(message,task,{batches:sequence,rows});if(r.sha256!==expectedSha256)fail('Source fingerprint mismatch');state='complete';return r;}
   fail('Unexpected child message');
  });},
  acknowledgeSent(n){return guard(()=>{if(pending===null||pending!==n)fail('Invalid acknowledgment');pending=null;});},
  take(){try{if(state!=='complete'||authorize(task)!==true)fail('Stage unavailable');state='consumed';const result=Object.freeze({rows,cells,stringUnits,metadataUnits,bytes,values:Object.freeze({...values}),dictionaryScope,schema,chunks:Object.freeze(chunks.splice(0))});return result;}catch(e){discard();throw e;}},
  discard,
  status(){return Object.freeze({state,sequence,rows,cells,stringUnits,metadataUnits,bytes,progress,pending});}
 });
}
