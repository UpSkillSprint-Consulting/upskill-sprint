import {DataError} from './dataset.mjs';
import {createIngestionStage} from './ingestion-stage.mjs';
import {verifySourceBlob} from './source-verification.mjs';
import {normalizeTaskIdentity,normalizeIngestionRequest,validateDiscovery,validateReport,validateFailure,validateActivity} from './ingestion-protocol.mjs';
// Internal workspace-worker transport. No adapter selection or registration API.
// A trusted factory supplies a dedicated fixed-module child. Do not accept
// a worker factory, URL or authorization callback from an untrusted message.
// onVerifyProgress(bytes) reports hashing; onVerified({size,sha256}) receives the
// verified or established fingerprint; onActivity(phase) is a liveness signal
// raised only for independently validated child batches (V-10).
export async function runIngestionTransport({workerFactory,blob,expected,maxSourceBytes,identity,width,limits,authorize,signal,idleMs=30000,maxMs=300000,request,onProgress,onVerifyProgress,onVerified,onActivity}={}){
 const error=(code,message)=>new DataError(code,message);
 const task=normalizeTaskIdentity(identity);
 // Optional only for the transport-level fixtures; production always supplies one.
 const adapterRequest=request===undefined?undefined:normalizeIngestionRequest(request),mode=adapterRequest?.mode??'import';
 if(typeof workerFactory!=='function'||typeof authorize!=='function'||![idleMs,maxMs].every(n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647)||maxMs<idleMs)throw error('INVALID_INGESTION_PROTOCOL','Invalid transport options');
 const allowed=()=>authorize(task)===true&&!signal?.aborted;
 if(!allowed())throw error('ABORTED','Ingestion not authorized');
 const start=performance.now();
 // Bound the caller-visible hashing wait. Native WebCrypto is not interruptible;
 // an abandoned digest may still complete in this worker, but cannot dispatch a child.
 let hashTimer,hashAbort;
 const verified=await Promise.race([verifySourceBlob(blob,expected,{maxBytes:maxSourceBytes,signal,onProgress:onVerifyProgress}),new Promise((_,reject)=>{hashAbort=()=>reject(error('ABORTED','Ingestion cancelled during source verification'));signal?.addEventListener('abort',hashAbort,{once:true});hashTimer=setTimeout(()=>reject(error('PREPARATION_TIMEOUT','Source verification exceeded deadline')),maxMs);if(signal?.aborted)hashAbort();})]).finally(()=>{clearTimeout(hashTimer);signal?.removeEventListener('abort',hashAbort);});
 if(!allowed())throw error('ABORTED','Ingestion not authorized');
 try{onVerified?.(verified);}catch{}
 if(performance.now()-start>=maxMs)throw error('PREPARATION_TIMEOUT','Source verification exceeded deadline');
 const stage=createIngestionStage({identity:task,width,total:verified.size,limits,expectedSha256:verified.sha256,authorize:allowed,dictionaryScope:adapterRequest?'task':'batch'});
 return new Promise((resolve,reject)=>{
  let child,timer,done=false,last=performance.now(),receipt=null,activity=0;
  const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  // Listeners are removed on every terminal path so neither the child handle
  // nor the stage (and its chunks) stay reachable after the task (A5).
  let onMessage=null,failed=null;
  const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);try{child?.terminate();}catch{}try{if(typeof child?.removeEventListener==='function'){if(onMessage)child.removeEventListener('message',onMessage);if(failed){child.removeEventListener('error',failed);child.removeEventListener('messageerror',failed);}}}catch{}child=null;if(err){stage.discard();reject(err);}else resolve(value);};
  const abort=()=>finish(error('ABORTED','Ingestion cancelled'));
  const deadline=()=>Math.min(start+maxMs,last+idleMs);
  const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(performance.now()<deadline())arm();else finish(error('PREPARATION_TIMEOUT','Ingestion exceeded deadline'));},Math.max(1,Math.ceil(deadline()-performance.now())));};
  try{
   child=workerFactory();
   child.addEventListener('message',onMessage=({data:m})=>{
    if(done)return;
    try{
     if(!allowed()){abort();return;}
     if(performance.now()>=deadline())throw error('PREPARATION_TIMEOUT','Late ingestion message');
     // Each batch and terminal result must prove receipt of the previous ACK.
     // Strip the transport-only field before the exact stage schema validation.
     if(m?.kind==='failure'){finish(validateFailure(m,task));return;}
     if(m?.kind==='activity'){activity=validateActivity(m,task,activity);last=performance.now();arm();try{onActivity?.('process');}catch{}return;}
     if(m?.kind==='discovery'||m?.kind==='report'){
      // Non-import tasks end without batches, after the full source total.
      const st=stage.status();
      if(m.kind!==(mode==='discover'||mode==='preview'?'discovery':mode==='validate'?'report':null)||st.sequence!==0||st.pending!==null||st.progress!==verified.size)throw error('INVALID_INGESTION_PROTOCOL','Unexpected terminal message');
      const value=m.kind==='discovery'?validateDiscovery(m,task):validateReport(m,task);
      if(!allowed()){abort();return;}
      stage.discard();finish(null,value);return;
     }
     if(m?.kind==='batch'&&mode!=='import')throw error('INVALID_INGESTION_PROTOCOL','Batches are not allowed for this task');
     let payload=m;
     if(m?.kind==='batch'||m?.kind==='result'){
      if(!Object.hasOwn(m,'receipt')||m.receipt!==receipt)throw error('INVALID_INGESTION_PROTOCOL','Missing or stale ACK receipt');
      const {receipt:unused,...rest}=m;payload=rest;
     }
     const reply=stage.receive(payload);
     if(!allowed()){abort();return;}
     if(performance.now()>=deadline())throw error('PREPARATION_TIMEOUT','Validation exceeded ingestion deadline');
     if(m.kind==='progress'){last=performance.now();arm();try{onProgress?.(stage.status().progress);}catch{}}
     // An accepted, independently validated batch is evidence of work: it renews
     // the idle budget (ARC-02); the absolute budget still bounds the task.
     else if(m.kind==='batch'){receipt=token();child.postMessage({...reply,receipt});stage.acknowledgeSent(reply.sequence);last=performance.now();arm();try{onActivity?.('process');}catch{}}
     else if(m.kind==='result'){finish(null,stage.take());}
    }catch(e){finish(e);}
   });
   failed=e=>{e?.preventDefault?.();finish(error('PREPARATION_FAILED','Ingestion child failed'));};
   child.addEventListener('error',failed);child.addEventListener('messageerror',failed);
   signal?.addEventListener('abort',abort,{once:true});
   if(!allowed()){abort();return;}
   arm();child.postMessage({protocol:1,kind:'prepare',...task,source:blob,sha256:verified.sha256,...(adapterRequest?{request:adapterRequest,batchBytes:limits.batchBytes}:{})});
  }catch(e){finish(e);}
 });
}
