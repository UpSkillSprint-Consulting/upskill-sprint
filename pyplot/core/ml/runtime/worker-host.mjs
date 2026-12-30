// The worker's side of an ML job. It takes checked requests, runs one at a time in small steps, and listens for "cancel" between steps.
// It knows nothing about models. An engine does the work; without one, every request is refused.
import {DataError} from '../../data-error.mjs';
import {storedBytes} from '../contracts/base.mjs';
import {readMLCapabilities} from '../contracts/capabilities.mjs';
import {PROTOCOL,readRequest} from '../contracts/messages.mjs';
import {BUDGETS} from './budgets.mjs';
import {RuntimeFault,startPython} from './python-runtime.mjs';

const CONTRACT_FAILURES={ML_CONTRACT_LIMIT:'UNSUPPORTED',ML_CONTRACT_VERSION:'UNSUPPORTED'};
/** Turns any error into one of the codes in the contract, with a short message. */
export function failureOf(error,stage='run'){
 const message=String(error?.message??error).trim().split('\n').at(-1).slice(0,500)||'Unknown error';
 if(error instanceof RuntimeFault)return {code:error.code,message};
 if(error instanceof DataError)return {code:CONTRACT_FAILURES[error.code]??(stage==='read'?'DATA_INVALID':'INTERNAL'),message};
 const words=`${error?.type??''} ${error?.name??''} ${message}`;
 if(/MemoryError|out of memory|memory access out of bounds|allocation failed|cannot enlarge memory/i.test(words))return {code:'OUT_OF_MEMORY',message:'There was not enough memory for this job'};
 if(error?.name==='PythonError')return {code:'FIT_FAILED',message};
 return {code:'INTERNAL',message};
}
class Stopped extends Error{}
/** Lets waiting messages in. Python blocks the worker, so "cancel" can only be heard here. */
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));

/**
 * Waits until the worker before this one is really gone, then holds the place until this worker ends.
 * The browser gives the lock back only when a worker has stopped, so two runtimes never need memory at once.
 */
async function takeTurn(scope,waitMs){
 const locks=scope.navigator?.locks;
 if(!locks||!scope.name)throw new RuntimeFault('RUNTIME_UNAVAILABLE','This browser cannot run ML jobs safely');
 const signal=AbortSignal.timeout(waitMs);
 await new Promise((resolve,reject)=>{
  locks.request(scope.name,{signal},()=>{resolve();return new Promise(()=>{});}).catch(()=>reject(new RuntimeFault('RUNTIME_UNAVAILABLE','The browser is still running the last job. Wait a little, or save your work and reload the page to end it')));
 });
}
/**
 * `engine` is {manifest, sources, openRun, openFinalTest}. Each open call gives a job with:
 *   steps()      a generator that does one piece of work, then yields {stage, done, total, warnings}
 *   checkpoint() what is finished so far, as a "partial" result, or null. The same object until there is more
 *   finish()     the completed result, or the final test scores
 *   model        what to keep for the final test, for a run
 */
export function serveRuntime({engine=null,scope=globalThis,start=startPython,budgets=BUDGETS,now=()=>performance.now()}={}){
 const manifest=engine&&readMLCapabilities(engine.manifest),models=new Map(),scored=new Set();
 let epoch=null,runtime=null,active=null;
 const send=(type,runId,rest={})=>scope.postMessage({protocol:PROTOCOL,epoch,runId,type,...rest});
 /** Two private notes to the page, outside the contract: memory in use, and work to fall back on if this worker has to be ended. */
 const status=()=>scope.postMessage({private:'status',epoch,heapBytes:runtime?.heapBytes??0});
 const note=(runId,result)=>scope.postMessage({private:'checkpoint',epoch,runId,result});

 async function ready(runId){
  if(runtime)return;
  let files=0;
  send('progress',runId,{stage:'loading',done:0,total:100,warnings:[]});
  await takeTurn(scope,budgets.replaceMs);
  runtime=await start({sources:engine.sources,scope,onFile:(done,total)=>{const next=Math.min(99,Math.floor(done/total*100));if(next>files){files=next;send('progress',runId,{stage:'loading',done:next,total:100,warnings:[]});}}});
 }
 async function work(request){
  const {runId}=request,run=request.type==='run';
  let job=null,fits=0,noted=null,stage='read';
  const partial=()=>{try{return run?job?.checkpoint?.()??null:null;}catch{return null;}};
  try{
   if(!run){
    // One look at the held-back rows for each opening in the ledger, whatever happens next.
    if(scored.has(request.ledgerEntry))throw new DataError('ML_CONTRACT_STATE','This final test was already scored');
    const kept=models.get(request.modelId);
    if(!kept||Object.keys(kept.hashes).some(key=>kept.hashes[key]!==request.hashes[key]))throw new DataError('ML_CONTRACT_STATE','The trained model is no longer in memory');
   }
   send('accepted',runId,{hashes:request.hashes});stage='run';
   await ready(runId);await pause();
   if(active.stop)throw new Stopped();
   const deadline=now()+request.limits.seconds*1000,shared={request,runtime,manifest,epoch};
   if(!run)scored.add(request.ledgerEntry);
   job=run?engine.openRun(shared):engine.openFinalTest({...shared,model:models.get(request.modelId).model});
   for await(const step of job.steps()){
    if(step.stage!=='preparing')fits++;
    send('progress',runId,step);
    const saved=partial();if(saved!==noted)note(runId,noted=saved);
    await pause();
    if(active.stop)throw new Stopped();
    if(now()>deadline)throw new RuntimeFault('TIME_LIMIT','The time limit was reached');
   }
   const answer=job.finish();
   if(storedBytes(answer)>request.limits.resultBytes)throw new RuntimeFault('RESULT_TOO_LARGE','The result is larger than this job allows');
   if(run){
    models.set(answer.modelId,{model:job.model,hashes:request.hashes});
    while(models.size>budgets.models){const [oldest,item]=models.entries().next().value;item.model?.destroy?.();models.delete(oldest);}
   }
   status();
   if(run)send('completed',runId,{result:answer});else send('tested',runId,answer);
  }catch(error){
   const result=partial();
   try{job?.close?.();}catch{}
   status();
   if(error instanceof Stopped)send('cancelled',runId,{fitsFinished:fits,result});
   else{const {code,message}=failureOf(error,stage);send('failed',runId,{code,message,step:null,result});}
  }
 }
 scope.onmessage=async({data})=>{
  let request;
  // The first message decides which page session this worker belongs to. It never serves another.
  if(epoch===null&&Number.isSafeInteger(data?.epoch))epoch=data.epoch;
  if(data?.epoch!==epoch||typeof data?.runId!=='string')return;
  try{
   if(!engine)throw new RuntimeFault('UNSUPPORTED','No model engine is installed');
   request=readRequest(data,engine.manifest);
  }catch(error){
   if(data.type==='run'||data.type==='final-test'){const {code,message}=failureOf(error,'read');send('failed',data.runId,{code,message,step:null,result:null});}
   return;
  }
  if(request.type==='cancel'){if(active?.runId===request.runId)active.stop=true;return;}
  if(request.type==='release'){models.get(request.modelId)?.model?.destroy?.();models.delete(request.modelId);return;}
  if(active){send('failed',request.runId,{code:'INTERNAL',message:'Another job is running',step:null,result:null});return;}
  active={runId:request.runId,stop:false};
  try{await work(request);}finally{active=null;}
 };
}
