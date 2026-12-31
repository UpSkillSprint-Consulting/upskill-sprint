// The page's side of ML jobs: one worker, one job at a time, and a short queue.
// It shares nothing with the worksheet worker, so ending an ML job can never harm a worksheet.
import {DataError} from '../../data-error.mjs';
import {canonical,checkBytes} from '../contracts/base.mjs';
import {readMLCapabilities} from '../contracts/capabilities.mjs';
import {LIMITS} from '../contracts/limits.mjs';
import {createRunTracker,makeFinalTestRequest,makeRunRequest,PROTOCOL,transferList} from '../contracts/messages.mjs';
import {makeRunContext} from '../contracts/run-context.mjs';
import {readMLResult} from '../contracts/result.mjs';
import {BUDGETS,checkCost,FATAL,fitsNeeded,RUNTIME_LOCK,timeLeft} from './budgets.mjs';

/**
 * Whether ending a worker by force is safe and useful here. In WebKit it is neither: it cannot interrupt compiled code, and doing it to a
 * busy worker can freeze and then crash the whole page, with the worksheet in it. So there the worker is asked to stop. It says when its
 * current fit has ended and it is idle, and only then is it ended. That made crashes rare, but did not stop them, so ML jobs are refused in
 * WebKit unless `allowWebKit` is set. Every browser on iPhone and iPad is WebKit, whatever its name.
 */
export const endsByForce=(agent=globalThis.navigator?.userAgent??'')=>!/AppleWebKit\//.test(agent)||/Chrom(e|ium)\//.test(agent);
const refuse=(code,message)=>{throw new DataError(code,message);};
/** Counts every worker made on this page, so an answer from an earlier worker can never match a later one. */
let epochs=0;
/** While a worker that was asked to close is still there. Shared by every lane on this page, so a new sign-in waits for it too. */
let leaving=null;
/** Resolves when no ML worker is left in this browser, or after `ms`. */
const untilGone=ms=>globalThis.navigator.locks.request(RUNTIME_LOCK,{signal:AbortSignal.timeout(ms)},()=>{}).catch(()=>{});
const CLOSED=Object.freeze({status:'refused',code:'ML_LANE_CLOSED',message:'The sign-in or the project changed, so this job was dropped',event:null,result:null});

/**
 * `gate` is the session's word on access. It is asked when a job is handed in, before a waiting job starts, and before an answer is
 * given out, so holding on to this object or to a job gives nobody more than the session allows:
 *   check()    throws unless work is allowed right now
 *   state()    'open', 'wait' (access is being checked, or the workspace is locked) or 'closed' (for good)
 *   changed()  resolves when the state may have changed
 * `createWorker()` makes the ML worker. `cost` is the engine's estimate, see `checkCost`. `onChange(job)` is called when a job moves on.
 *
 * A job's `done` always resolves, and it is the only way to get an answer:
 *   {status:'completed'|'tested'|'cancelled'|'failed'|'refused', code, message, event, result}
 * where `result` is the finished result, the part that was finished, or null. "refused" means that access or the project changed.
 *
 * `cancel()` returns true if the job had not ended. From then on no chosen model and no final test score is ever given out, even if the
 * worker had just finished. A final test that was cancelled has still used its rows: close it in the ledger as abandoned.
 */
export class MLJobLane{
 #manifest;#gate;#cost;#create;#change;#budgets;#now;#worker=null;#epoch=0;#warm=false;#active=null;#queue=[];#held=new Set();#used=new Set();
 #models=new Set();#heap=0;#closed=false;#generation=0;#idle=null;#watching=false;#force;#gone;#allowed;#heard=false;#pausing=false;
 constructor({manifest,gate,cost,createWorker,onChange=()=>{},budgets=BUDGETS,now=()=>performance.now(),force=endsByForce(),gone=untilGone,allowWebKit=false}){
  if([createWorker,cost,gate?.check,gate?.state,gate?.changed].some(item=>typeof item!=='function'))refuse('ML_LANE_INVALID','ML jobs need a worker, a cost estimate and an access check');
  this.#manifest=readMLCapabilities(manifest);this.#gate=gate;this.#cost=cost;this.#create=createWorker;this.#change=onChange;this.#budgets=budgets;this.#now=now;this.#force=force;this.#gone=gone;this.#allowed=force||allowWebKit===true;
 }
 get closed(){return this.#closed;}
 get busy(){return this.#active!==null;}
 get waiting(){return this.#queue.length;}
 get epoch(){return this.#epoch;}
 get heapBytes(){return this.#heap;}
 /** Bytes of data held on the page for jobs that have not ended. */
 get heldBytes(){return [this.#active,...this.#queue].reduce((sum,job)=>sum+(job?.bytes??0),0);}
 #access(){return this.#closed?'closed':this.#gate.state();}
 /** Whether the worker still has this trained model. Ask before opening a final test in the ledger. */
 holds(modelId){return this.#access()==='open'&&this.#models.has(modelId);}
 #admit(runId){
  if(this.#closed)refuse('ML_LANE_CLOSED','ML jobs are not available');
  this.#gate.check();
  if(!this.#allowed)refuse('ML_BROWSER_UNSUPPORTED','ML jobs do not run in Safari or on iPhone and iPad yet. Use Chrome or Edge on a computer');
  if(this.#queue.length>=this.#budgets.queued)refuse('ML_QUEUE_FULL',`${this.#budgets.queued} jobs are already waiting. Wait for one to finish, or cancel it`);
  // A name is used once, also after its job has ended, so a late message can never fit a newer job.
  if(this.#used.has(runId))refuse('ML_RUN_DUPLICATE','This name was already used for a job. Give every job a new name');
 }
 /** Trains and compares models. The data is checked and copied now, so later worksheet edits cannot reach a waiting job. */
 run({runId,config,projection,split,limits}){
  this.#admit(runId);
  const request=makeRunRequest({epoch:1,runId,config,projection,split,manifest:this.#manifest,limits}),{cost,code,message}=checkCost(this.#cost(request),request,this.#budgets);
  if(code)refuse(code,message);
  return this.#add(request,makeRunContext({config:request.config,projection:request.projection,split:request.split,manifest:this.#manifest}),fitsNeeded(request.config),cost);
 }
 /** Scores the held-back rows once. The ledger entry must already be open and saved. */
 finalTest({runId,result,context,ledger,limits}){
  this.#admit(runId);
  if(!this.#models.has(result?.modelId))refuse('ML_MODEL_LOST','This trained model is no longer in memory. Train it again before the final test');
  return this.#add(makeFinalTestRequest({epoch:1,runId,result,context,ledger,manifest:this.#manifest,limits}),context,1,null);
 }
 release(modelId){if(this.#models.delete(modelId)){this.#post({type:'release',runId:'release',modelId});this.#rest();}}
 #add(request,context,fits,cost){
  const bytes=checkBytes(request,LIMITS.requestBytes,'The request');
  if(this.heldBytes+bytes>this.#budgets.heldBytes)refuse('ML_QUEUE_FULL','The waiting jobs already hold as much data as is allowed. Wait for one to finish, or cancel it');
  const job={id:request.runId,type:request.type,request,limits:request.limits,context,fits,cost,bytes,generation:this.#generation,state:'waiting',stage:null,fitMs:[],lastFit:0,deadline:null,partial:null,tracker:null,timer:null,settle:null};
  job.done=new Promise(resolve=>{job.settle=resolve;});job.dropped=new Promise(resolve=>{job.drop=resolve;});
  job.view=Object.freeze({id:job.id,type:job.type,done:job.done,context,cancel:()=>this.#cancel(job),
   get state(){return job.state;},get stage(){return job.stage;},get progress(){return job.progress??null;},
   /** Seconds left as a range, or null while it is not known. */
   get timeLeft(){return job.state==='running'?timeLeft(job.fitMs,job.fits-job.fitMs.length):null;}});
  this.#used.add(job.id);this.#queue.push(job);this.#next();return job.view;
 }
 #post(message,transfer=[]){this.#worker?.postMessage({protocol:PROTOCOL,epoch:this.#epoch,...message},transfer);}
 #announce(job){try{this.#change(job.view);}catch{/* A display fault must not stop a job. */}}
 #timer(job,ms,action){clearTimeout(job.timer);job.timer=setTimeout(()=>{if(this.#active===job)action();},ms);}

 #next(){
  if(this.#active||!this.#queue.length)return;
  const access=this.#access();
  if(access==='closed')return this.clear();
  if(access==='wait'){
   // A waiting job starts only once access is confirmed.
   if(!this.#watching){this.#watching=true;this.#gate.changed().then(()=>{this.#watching=false;this.#next();});}
   return;
  }
  const job=this.#queue[0];clearTimeout(this.#idle);
  // Python's reserved memory only shrinks with a new worker. A waiting final test needs its model, so it never causes a change.
  if(job.type==='run'&&(this.#heap>this.#budgets.recycleBytes||this.#heap+job.cost.peakBytes>this.#budgets.heapBytes))this.#retire();
  if(!this.#worker&&leaving){
   // The job stays in the queue, so everything above is asked again afterwards.
   if(!this.#pausing){this.#pausing=true;leaving.then(()=>{this.#pausing=false;this.#next();});}
   return;
  }
  this.#queue.shift();
  if(job.type==='final-test'&&!this.#models.has(job.request.modelId))return this.#end(job,{status:'failed',code:'ML_MODEL_LOST',message:'The trained model is no longer in memory'});
  this.#active=job;job.state='starting';
  try{
   if(!this.#worker)this.#spawn();
   const request={...job.request,epoch:this.#epoch};
   job.tracker=createRunTracker(request,job.context);
   // Starting Python has its own limit. With Python already running, the job's own time limit begins now.
   if(this.#warm)this.#begin(job);
   else this.#timer(job,this.#budgets.startSeconds*1000,()=>this.#break(job,'RUNTIME_UNAVAILABLE','The ML worker took too long to start'));
   this.#worker.postMessage(request,job.type==='run'?transferList(request):[]);
  }catch{this.#break(job,'RUNTIME_UNAVAILABLE','The ML worker could not start');return;}
  job.request=null;
  this.#announce(job);
 }
 /** Starts the clock of one job. It runs once; no later message moves it. The worker stops by itself between fits, and this ends the rest. */
 #begin(job){
  this.#warm=true;if(job.deadline!==null)return;
  const ms=job.limits.seconds*1000+this.#budgets.stopGraceMs;job.deadline=this.#now()+ms;job.lastFit=this.#now();
  if(job.state!=='stopping')this.#timer(job,ms,()=>this.#expire(job));
 }
 #expire(job){this.#break(job,'TIME_LIMIT','The time limit was reached');}
 #spawn(){
  const worker=this.#create();
  this.#worker=worker;this.#epoch=++epochs;this.#heap=0;this.#heard=false;
  worker.onmessage=({data})=>{if(this.#worker===worker){this.#heard=true;this.#receive(data);}};
  const broke=()=>{
   if(this.#worker!==worker)return; // Already given up. The live job belongs to another worker.
   // A worker that failed before its first word cannot read a request to close.
   if(!this.#heard)worker.terminate();
   if(this.#active)this.#break(this.#active,'INTERNAL','The ML worker stopped working. It may have run out of memory. Try a smaller job');
   else this.#retire();
  };
  worker.onerror=event=>{event?.preventDefault?.();broke();};worker.onmessageerror=broke;
 }
 /** The live worker said something that does not fit the live job. It cannot be trusted, and neither can its earlier work. */
 #distrust(job,why){job.partial=null;this.#break(job,'INTERNAL','The ML worker gave an answer that does not match the job: '+why);}
 #receive(data){
  const job=this.#active;
  if(data?.epoch!==this.#epoch)return;
  if(data.private==='status'){
   if(Number.isSafeInteger(data.heapBytes)&&data.heapBytes>=0)this.#heap=data.heapBytes;
   // The worker may have dropped a model to save memory. Its list decides.
   if(Array.isArray(data.models))for(const modelId of this.#models)if(!data.models.includes(modelId))this.#models.delete(modelId);
   return;
  }
  if(!job||data.runId!==job.id)return;
  if(data.private==='ready')return this.#begin(job);
  if(data.private==='checkpoint')return this.#checkpoint(job,data.result);
  const event=job.tracker.accept(data);
  if(!event)return this.#distrust(job,job.tracker.refusal);
  if(event.type==='accepted')return;
  if(event.type==='progress'){
   if(event.stage!=='loading'){this.#begin(job);if(job.state==='starting')job.state='running';}
   if(event.stage==='folds'){const now=this.#now();if(event.done>0)job.fitMs.push(now-job.lastFit);job.lastFit=now;}
   job.stage=event.stage;job.progress=Object.freeze({stage:event.stage,done:event.done,total:event.total,warnings:event.warnings});
   this.#announce(job);return;
  }
  const {code=null,message=null}=event,finished=event.type==='completed'||event.type==='tested';
  if(finished&&job.state==='stopping'){
   // Stopped just too late for the worker to notice. The model goes, and only the compared combinations are kept.
   if(event.type==='completed')this.#post({type:'release',runId:'release',modelId:event.result.modelId});
   return this.#end(job,{status:'cancelled',code:null,message:null,result:job.partial});
  }
  if(finished&&(job.deadline===null||this.#now()>job.deadline))return this.#expire(job);
  if(event.type==='completed'){
   if(this.#models.has(event.result.modelId))return this.#distrust(job,'the model has the name of an earlier one');
   this.#models.add(event.result.modelId);
  }
  if(FATAL.includes(code))this.#retire();
  if(job.state==='stopping')this.#end(job,{status:'cancelled',code:null,message:null,event:event.type==='cancelled'?event:null,result:event.result??job.partial});
  else this.#end(job,{status:event.type,code,message,event,result:event.result??null});
 }
 /** Finished work, in case the worker has to be ended. Each one is checked like an answer, and must continue the one before. */
 #checkpoint(job,value){
  try{
   if(job.type!=='run'||!['running','stopping'].includes(job.state))refuse('ML_CHECKPOINT','there is no work to report');
   checkBytes(value,job.limits.resultBytes,'The partial result');
   const result=job.context.checkResult(readMLResult(value),{runId:job.id,resultBytes:job.limits.resultBytes,complete:false}),before=job.partial?.trials??[];
   if(result.trials.length<=before.length||canonical(result.trials.slice(0,before.length))!==canonical(before))refuse('ML_CHECKPOINT','finished work was changed');
   job.partial=result;
  }catch(error){this.#distrust(job,error.message);}
 }
 #cancel(job){
  if(job.state==='waiting'){
   const at=this.#queue.indexOf(job);if(at<0)return false; // Already being dropped by clear().
   this.#queue.splice(at,1);this.#end(job,{status:'cancelled',code:null,message:null});return true;
  }
  if(this.#active!==job||job.state==='stopping')return false;
  job.state='stopping';this.#post({type:'cancel',runId:job.id});
  // A single fit cannot be interrupted, so the worker is told to end if it does not answer soon.
  this.#timer(job,this.#budgets.stopGraceMs,()=>this.#break(job,null,'Stopped. The browser may need some time to end the last fit','cancelled'));
  this.#announce(job);return true;
 }
 /** Gives up the worker as well as the job. The browser may take a while to end it; the next worker waits for that. */
 #break(job,code,message,status='failed'){
  // A stop that was accepted stays a stop, whatever happens to the worker after it.
  if(job.state==='stopping'&&status!=='cancelled'){status='cancelled';code=null;message=null;}
  const result=job.partial;this.#retire();job.tracker?.stop();
  this.#end(job,{status,code,message,result});
 }
 #end(job,{status,code,message,event=null,result=null}){
  clearTimeout(job.timer);job.state='ended';job.partial=null;job.request=null;job.bytes=0;
  if(this.#active===job)this.#active=null;
  this.#deliver(job,Object.freeze({status,code,message,event,result}));
  this.#announce(job);this.#next();this.#rest();
 }
 /** Hands an answer over only while access is confirmed, to the project that asked. Until then it waits here, out of reach. */
 async #deliver(job,outcome){
  this.#held.add(job);
  while(job.generation===this.#generation&&this.#access()==='wait')await Promise.race([this.#gate.changed(),job.dropped]);
  this.#held.delete(job);
  job.settle(job.generation===this.#generation&&this.#access()==='open'?outcome:CLOSED);
 }
 /** Frees the memory of a worker that nobody is using. */
 #rest(){
  clearTimeout(this.#idle);
  if(this.#worker&&!this.#active&&!this.#models.size)this.#idle=setTimeout(()=>this.#retire(),this.#budgets.idleMs);
 }
 #retire(){
  clearTimeout(this.#idle);
  const worker=this.#worker;this.#worker=null;this.#warm=false;this.#models.clear();this.#heap=0;
  if(worker){worker.onmessage=worker.onerror=worker.onmessageerror=null;if(this.#force)worker.terminate();else this.#dismiss(worker);}
 }
 #dismiss(worker){
  const epoch=this.#epoch;
  worker.onmessage=({data})=>{if(data?.private==='idle'&&data.epoch===epoch){worker.onmessage=null;setTimeout(()=>worker.terminate(),this.#budgets.settleMs);}};
  worker.postMessage({private:'close',epoch});
  const wait=leaving=this.#gone(this.#budgets.leaveMs).then(()=>{if(leaving===wait)leaving=null;});
 }
 /**
  * Drops every job, waiting answer and model. Use it when another project opens.
  * Work that belonged to the last project must not appear in the next one.
  */
 clear(){
  const jobs=[this.#active,...this.#queue].filter(Boolean);
  this.#generation++;this.#queue=[];this.#retire();
  for(const job of jobs){job.partial=null;job.tracker?.stop();this.#end(job,{status:'refused'});}
  for(const job of this.#held)job.drop();
 }
 /** The same, for good. Used when a person signs out or loses access. */
 close(){this.#closed=true;this.clear();}
}
