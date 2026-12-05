import {DataError} from './dataset.mjs';

// Internal, parser-independent supervisor. Instantiate inside the workspace
// worker, never in the UI. This module does not read files or register data.
// A trusted caller supplies a private child worker and its input/transfer list.
// Child output is untrusted staged data, not an authorized registry mutation.
export function runIsolatedPreparation({workerFactory,payload,transfer=[],signal,idleMs=30000,maxMs=300000,cancelGraceMs=5000,onProgress=()=>{}}={}){
 if(typeof workerFactory!=='function'||typeof onProgress!=='function'||!Array.isArray(transfer)||![idleMs,maxMs,cancelGraceMs].every(v=>Number.isSafeInteger(v)&&v>0&&v<=2147483647)||maxMs<idleMs)return Promise.reject(new DataError('INVALID_PREPARATION','Invalid preparation supervisor configuration'));
 if(signal?.aborted)return Promise.reject(new DataError('ABORTED','Preparation cancelled before dispatch'));
 return new Promise((resolve,reject)=>{
  let child;
  try{child=workerFactory();}catch{reject(new DataError('PREPARATION_FAILED','Unable to start preparation worker'));return;}
  const started=performance.now();let last=started,sequence=0,completed=0,total=null,timer,done=false,cancelling=false,cancelDeadline,reason;
  const dispose=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);try{child.terminate();}catch{/* child already stopped */}};
  function finish(error,value){if(done)return;done=true;dispose();if(error)reject(error);else resolve(value);}
  function cancel(code){if(done||cancelling)return;cancelling=true;reason=code;cancelDeadline=performance.now()+cancelGraceMs;try{child.postMessage({protocol:1,kind:'cancel'});}catch{/* wait for grace */}arm();}
  function abort(){cancel('ABORTED');}
  function cancellationError(){return new DataError(reason,reason==='ABORTED'?'Preparation cancelled':'Preparation exceeded its time budget');}
  function arm(){
   clearTimeout(timer);
   const deadline=cancelling?cancelDeadline:Math.min(last+idleMs,started+maxMs);
   timer=setTimeout(()=>{
    if(done)return;
    if(performance.now()<deadline){arm();return;}
    if(cancelling){finish(cancellationError());return;}
    cancel('PREPARATION_TIMEOUT');
   },Math.max(1,Math.ceil(deadline-performance.now())));
  }
  try{
   child.addEventListener('message',event=>{
    if(done)return;
    const m=event.data;
    if(m?.protocol!==1)return;
    // Reject a late completion even if the watchdog timer has not been serviced.
    const now=performance.now();
    if(!cancelling&&now>=Math.min(last+idleMs,started+maxMs))cancel('PREPARATION_TIMEOUT');
    if(cancelling&&now>=cancelDeadline){finish(cancellationError());return;}
    // No success may escape a cancelled preparation. Unlike registration,
    // the child has no authority to commit anything, so discarding is safe.
    if(m.kind==='result'){
     if(cancelling){finish(cancellationError());return;}
     if(m.ok===true)finish(null,m.value);
     else if(m.ok===false)finish(new DataError('PREPARATION_FAILED','Preparation worker reported failure'));
     return;
    }
    if(m.kind==='progress'&&!cancelling&&Number.isSafeInteger(m.sequence)&&m.sequence>sequence&&Number.isSafeInteger(m.completed)&&m.completed>completed&&Number.isSafeInteger(m.total)&&m.total>=m.completed&&(total===null||m.total===total)){
     // Only strictly increasing completed units with a stable total extend idle time.
     sequence=m.sequence;completed=m.completed;total=m.total;last=performance.now();arm();
     try{onProgress(Object.freeze({sequence,completed:m.completed,total:m.total}));}catch{finish(new DataError('PREPARATION_FAILED','Preparation progress consumer failed'));}
    }
   });
   const failed=event=>{event?.preventDefault?.();finish(cancelling?cancellationError():new DataError('PREPARATION_FAILED','Preparation worker failed'));};
   child.addEventListener('error',failed);child.addEventListener('messageerror',failed);
   signal?.addEventListener('abort',abort,{once:true});
   arm();
   child.postMessage({protocol:1,kind:'prepare',payload},transfer);
   if(signal?.aborted)abort();
  }catch{finish(new DataError('PREPARATION_FAILED','Unable to dispatch preparation'));}
 });
}
