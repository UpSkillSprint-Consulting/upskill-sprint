// The worker's side of an ML job. It takes checked requests, runs one at a time in small steps, and listens for "cancel" between steps.
// It knows nothing about models. An engine does the work; without one, every request is refused.
import {DataError} from '../../data-error.mjs';
import {storedBytes} from '../contracts/base.mjs';
import {readMLCapabilities} from '../contracts/capabilities.mjs';
import {PROTOCOL,readRequest} from '../contracts/messages.mjs';
import {BUDGETS,checkCost,RUNTIME_LOCK} from './budgets.mjs';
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
 * Waits until any other ML worker of this site is really gone, then holds the place until this worker ends. The browser gives the
 * lock back only when a worker has stopped. The name is fixed here, so no page, project or sign-in can go around it.
 */
async function takeTurn(scope,waitMs,quit){
 const locks=scope.navigator?.locks;
 if(!locks)throw new RuntimeFault('RUNTIME_UNAVAILABLE','This browser cannot run ML jobs safely');
 const signal=AbortSignal.any([AbortSignal.timeout(waitMs),quit]);
 await new Promise((resolve,reject)=>{
  locks.request(RUNTIME_LOCK,{signal},()=>{resolve();return new Promise(()=>{});}).catch(()=>reject(new RuntimeFault('RUNTIME_UNAVAILABLE','Another ML job is still running in this browser. It may be an earlier job that the browser could not end, or one in another PyPlot tab. Wait a little. If that does not help, save your work, quit the browser completely and open PyPlot again')));
 });
}
/**
 * `engine` is {manifest, sources, cost, openRun, openFinalTest}. `cost({config,projection,split})` gives the memory and time a job needs,
 * see `checkCost`. An engine without it cannot run. Each open call gets {request, runtime, manifest, modelId} and gives a job with:
 *   steps()      a generator that does one piece of work, then yields {stage, done, total, warnings}
 *   checkpoint() what is finished so far, as a "partial" result, or null. The same object until there is more
 *   finish()     the completed result, or the final test scores
 *   model        what to keep for the final test, for a run. It is stored under the `modelId` that the job was given
 *   close()      frees everything the job made. Called when the job stops or fails, never after it succeeds
 */
export function serveRuntime({engine=null,scope=globalThis,start=startPython,budgets=BUDGETS,now=()=>performance.now()}={}){
 const manifest=engine&&readMLCapabilities(engine.manifest),models=new Map(),scored=new Set();
 let epoch=null,runtime=null,active=null,closing=false;const quit=new AbortController();
 const send=(type,runId,rest={})=>scope.postMessage({protocol:PROTOCOL,epoch,runId,type,...rest});
 /**
  * Private notes to the page, outside the contract. "ready": Python has started and the time limit begins now. "status": memory in use and
  * the models that are really here. "checkpoint": finished work to fall back on if this worker has to be ended.
  */
 const tell=(note,rest)=>scope.postMessage({private:note,epoch,...rest});
 const status=()=>tell('status',{heapBytes:runtime?.heapBytes??0,models:[...models.keys()]});
 const drop=modelId=>{const item=models.get(modelId);models.delete(modelId);item?.model?.destroy?.();};
 const heldByModels=()=>[...models.values()].reduce((sum,item)=>sum+item.bytes,0);

 async function ready(runId){
  if(runtime)return;
  let files=0;
  send('progress',runId,{stage:'loading',done:0,total:100,warnings:[]});
  await takeTurn(scope,budgets.replaceMs,quit.signal);
  runtime=await start({sources:engine.sources,scope,heapBytes:budgets.heapBytes,onFile:(done,total)=>{const next=Math.min(99,Math.floor(done/total*100));if(next>files){files=next;send('progress',runId,{stage:'loading',done:next,total:100,warnings:[]});}}});
 }
 async function work(request){
  const {runId}=request,run=request.type==='run',modelId='model-'+crypto.randomUUID();
  let job=null,fits=0,noted=null,stage='read',deadline=Infinity,cost=null;
  const partial=()=>{try{return run?job?.checkpoint?.()??null:null;}catch{return null;}};
  /** After every piece of work, and once more when the answer is ready to send. */
  const settle=async()=>{
   await pause();
   if(active.stop)throw new Stopped();
   if(now()>deadline)throw new RuntimeFault('TIME_LIMIT','The time limit was reached');
   if(runtime.heapBytes>budgets.heapBytes)throw new RuntimeFault('OUT_OF_MEMORY','This job used more memory than ML jobs are allowed');
  };
  try{
   if(run){
    const checked=checkCost(engine.cost?.(request),request,budgets);
    if(checked.code)throw new RuntimeFault('UNSUPPORTED',checked.message);
    cost=checked.cost;
   }else{
    // One look at the held-back rows for each opening in the ledger, whatever happens next.
    if(scored.has(request.ledgerEntry))throw new DataError('ML_CONTRACT_STATE','This final test was already scored');
    const kept=models.get(request.modelId);
    if(!kept||Object.keys(kept.hashes).some(key=>kept.hashes[key]!==request.hashes[key]))throw new DataError('ML_CONTRACT_STATE','The trained model is no longer in memory');
   }
   send('accepted',runId,{hashes:request.hashes});stage='run';
   await ready(runId);await settle();
   if(run&&runtime.heapBytes+cost.peakBytes>budgets.heapBytes)throw new RuntimeFault('OUT_OF_MEMORY','There is not enough memory left for this job');
   // The time limit covers everything from here: preparing, fitting, scoring and packing the answer. Nothing extends it.
   tell('ready',{runId});deadline=now()+request.limits.seconds*1000;
   const shared={request,runtime,manifest,modelId};
   if(!run)scored.add(request.ledgerEntry);
   job=run?engine.openRun(shared):engine.openFinalTest({...shared,model:models.get(request.modelId).model});
   for await(const step of job.steps()){
    if(step.stage!=='preparing')fits++;
    send('progress',runId,step);
    const saved=partial();
    if(saved!==noted){
     if(storedBytes(saved)>request.limits.resultBytes)throw new RuntimeFault('RESULT_TOO_LARGE','The result is larger than this job allows');
     tell('checkpoint',{runId,result:noted=saved});
    }
    await settle();
   }
   const answer=job.finish();
   if(storedBytes(answer)>request.limits.resultBytes)throw new RuntimeFault('RESULT_TOO_LARGE','The result is larger than this job allows');
   if(run&&answer.modelId!==modelId)throw new RuntimeFault('INTERNAL','The engine used another name for its model');
   // The last moment to stop. A stop that arrives later finds a finished job, and the page then drops the model itself.
   await settle();
   if(run){
    models.set(modelId,{model:job.model,hashes:request.hashes,bytes:cost.modelBytes});
    while(models.size>budgets.models||heldByModels()>budgets.modelBytes)drop(models.keys().next().value);
   }
   status();
   if(run)send('completed',runId,{result:answer});else send('tested',runId,answer);
  }catch(error){
   const result=error.code==='RESULT_TOO_LARGE'?null:partial();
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
  if(data?.epoch!==epoch)return;
  // The page is done with this worker, but does not want to end it in the middle of something. It does no more work after this.
  if(data?.private==='close'){closing=true;quit.abort();if(active)active.stop=true;else tell('idle');return;}
  if(closing)return;
  if(typeof data?.runId!=='string')return;
  try{
   if(!engine)throw new RuntimeFault('UNSUPPORTED','No model engine is installed');
   request=readRequest(data,engine.manifest);
  }catch(error){
   if(data.type==='run'||data.type==='final-test'){const {code,message}=failureOf(error,'read');send('failed',data.runId,{code,message,step:null,result:null});}
   return;
  }
  if(request.type==='cancel'){if(active?.runId===request.runId)active.stop=true;return;}
  if(request.type==='release'){drop(request.modelId);status();return;}
  if(active){send('failed',request.runId,{code:'INTERNAL',message:'Another job is running',step:null,result:null});return;}
  active={runId:request.runId,stop:false};
  try{await work(request);}finally{active=null;if(closing)tell('idle');}
 };
}
