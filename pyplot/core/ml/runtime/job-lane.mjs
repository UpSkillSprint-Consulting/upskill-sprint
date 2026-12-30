// The page's side of ML jobs: one worker, one job at a time, and a short queue.
// It shares nothing with the worksheet worker, so ending an ML job can never harm a worksheet.
import {DataError} from '../../data-error.mjs';
import {readMLCapabilities} from '../contracts/capabilities.mjs';
import {createRunTracker,makeFinalTestRequest,makeRunRequest,PROTOCOL,transferList} from '../contracts/messages.mjs';
import {makeRunContext} from '../contracts/run-context.mjs';
import {readMLResult} from '../contracts/result.mjs';
import {BUDGETS,FATAL,fitsNeeded,tableBytes,timeLeft} from './budgets.mjs';

const refuse=(code,message)=>{throw new DataError(code,message);};
/** Counts every worker made on this page, so an answer from an earlier worker can never match a later one. */
let epochs=0;

/**
 * `createWorker(name)` makes the ML worker. The name is shared by every worker of this lane; each one waits until the last is gone.
 * `onChange(job)` is called when a job moves on. A job's `done` always resolves, with
 *   {status:'completed'|'tested'|'cancelled'|'failed', code, message, event, result}
 * where `result` is the finished result, the part that was finished, or null.
 */
export class MLJobLane{
 #manifest;#create;#change;#budgets;#now;#name;#worker=null;#epoch=0;#active=null;#queue=[];#models=new Set();#heap=0;#closed=false;#idle=null;
 constructor({manifest,createWorker,onChange=()=>{},budgets=BUDGETS,now=()=>performance.now()}){
  if(typeof createWorker!=='function')refuse('ML_LANE_INVALID','An ML worker is needed');
  this.#manifest=readMLCapabilities(manifest);this.#create=createWorker;this.#change=onChange;this.#budgets=budgets;this.#now=now;
  this.#name='pyplot-ml-'+crypto.randomUUID();
 }
 get closed(){return this.#closed;}
 get busy(){return this.#active!==null;}
 get waiting(){return this.#queue.length;}
 get epoch(){return this.#epoch;}
 get heapBytes(){return this.#heap;}
 /** Whether the worker still has this trained model. Ask before opening a final test in the ledger. */
 holds(modelId){return !this.#closed&&this.#models.has(modelId);}
 #admit(){
  if(this.#closed)refuse('ML_LANE_CLOSED','ML jobs are not available');
  if(this.#queue.length>=this.#budgets.queued)refuse('ML_QUEUE_FULL',`${this.#budgets.queued} jobs are already waiting. Wait for one to finish, or cancel it`);
 }
 /** Trains and compares models. The data is checked and copied now, so later worksheet edits cannot reach a waiting job. */
 run({runId,config,projection,split,limits}){
  this.#admit();this.#unique(runId);
  const request=makeRunRequest({epoch:1,runId,config,projection,split,manifest:this.#manifest,limits}),bytes=tableBytes(request.config,request.projection);
  if(bytes>this.#budgets.tableBytes)refuse('ML_TOO_LARGE',`This job could need a table of ${Math.ceil(bytes/1048576)} MB. The limit is ${Math.floor(this.#budgets.tableBytes/1048576)} MB. Use fewer rows, or leave out columns with many different values`);
  return this.#add(request,makeRunContext({config:request.config,projection:request.projection,split:request.split,manifest:this.#manifest}),fitsNeeded(request.config));
 }
 /** Scores the held-back rows once. The ledger entry must already be open and saved. */
 finalTest({runId,result,context,ledger,limits}){
  this.#admit();this.#unique(runId);
  if(!this.holds(result?.modelId))refuse('ML_MODEL_LOST','This trained model is no longer in memory. Train it again before the final test');
  return this.#add(makeFinalTestRequest({epoch:1,runId,result,context,ledger,manifest:this.#manifest,limits}),context,1);
 }
 #unique(runId){if([this.#active,...this.#queue].some(job=>job?.id===runId))refuse('ML_RUN_DUPLICATE','A job with this name is already in the list');}
 release(modelId){if(this.#models.delete(modelId)){this.#post({type:'release',runId:'release',modelId});this.#rest();}}
 #add(request,context,fits){
  const job={id:request.runId,type:request.type,request,limits:request.limits,context,fits,state:'waiting',stage:null,fitMs:[],lastFit:0,partial:null,tracker:null,timer:null,settle:null};
  job.done=new Promise(resolve=>{job.settle=resolve;});
  job.view=Object.freeze({id:job.id,type:job.type,done:job.done,context,cancel:()=>this.#cancel(job),
   get state(){return job.state;},get stage(){return job.stage;},get progress(){return job.progress??null;},
   /** Seconds left as a range, or null while it is not known. */
   get timeLeft(){return job.state==='running'?timeLeft(job.fitMs,job.fits-job.fitMs.length):null;}});
  this.#queue.push(job);this.#next();return job.view;
 }
 #post(message,transfer=[]){this.#worker?.postMessage({protocol:PROTOCOL,epoch:this.#epoch,...message},transfer);}
 #announce(job){try{this.#change(job.view);}catch{/* A display fault must not stop a job. */}}
 #timer(job,ms,action){clearTimeout(job.timer);job.timer=setTimeout(()=>{if(this.#active===job)action();},ms);}

 #next(){
  if(this.#active||!this.#queue.length)return;
  const job=this.#queue.shift();clearTimeout(this.#idle);
  // Python's reserved memory only shrinks with a new worker. A waiting final test needs its model, so it never causes a change.
  if(job.type==='run'&&this.#heap>this.#budgets.recycleBytes)this.#retire();
  if(job.type==='final-test'&&!this.#models.has(job.request.modelId))return this.#end(job,{status:'failed',code:'ML_MODEL_LOST',message:'The trained model is no longer in memory'});
  this.#active=job;
  try{
   if(!this.#worker)this.#spawn();
   const request={...job.request,epoch:this.#epoch};
   job.tracker=createRunTracker(request,job.context);job.state='starting';
   this.#worker.postMessage(request,job.type==='run'?transferList(request):[]);
  }catch{this.#break(job,'RUNTIME_UNAVAILABLE','The ML worker could not start');return;}
  job.request=null;
  this.#timer(job,this.#budgets.startSeconds*1000,()=>this.#break(job,'RUNTIME_UNAVAILABLE','The ML worker took too long to start'));
  this.#announce(job);
 }
 #spawn(){
  const worker=this.#create(this.#name);
  this.#worker=worker;this.#epoch=++epochs;this.#heap=0;
  worker.onmessage=({data})=>{if(this.#worker===worker)this.#receive(data);};
  const broke=()=>{
   if(this.#active)this.#break(this.#active,'INTERNAL','The ML worker stopped working. It may have run out of memory. Try a smaller job');
   else this.#retire();
  };
  worker.onerror=event=>{event?.preventDefault?.();broke();};worker.onmessageerror=broke;
 }
 #receive(data){
  const job=this.#active;
  if(data?.epoch!==this.#epoch)return;
  if(data.private==='status'){if(Number.isSafeInteger(data.heapBytes)&&data.heapBytes>=0)this.#heap=data.heapBytes;return;}
  if(!job||data.runId!==job.id)return;
  if(data.private==='checkpoint'){job.partial=data.result;return;}
  const event=job.tracker.accept(data);
  // This is the live worker answering the live job. A message that does not fit means it cannot be trusted, and neither can its earlier work.
  if(!event){job.partial=null;return this.#break(job,'INTERNAL','The ML worker gave an answer that does not match the job: '+job.tracker.refusal);}
  if(event.type==='accepted')return;
  if(event.type==='progress'){
   if(event.stage!=='loading'&&job.state==='starting'){
    job.state='running';job.lastFit=this.#now();
    // The worker keeps this limit itself between fits. This one is for a fit that never ends.
    this.#timer(job,job.limits.seconds*1000+this.#budgets.stopGraceMs,()=>this.#break(job,'TIME_LIMIT','The time limit was reached'));
   }else if(event.stage==='folds'){
    const now=this.#now();if(event.done>0)job.fitMs.push(now-job.lastFit);job.lastFit=now;
   }
   job.stage=event.stage;job.progress=Object.freeze({stage:event.stage,done:event.done,total:event.total,warnings:event.warnings});
   this.#announce(job);return;
  }
  if(event.type==='completed'){this.#models.add(event.result.modelId);while(this.#models.size>this.#budgets.models)this.#models.delete(this.#models.values().next().value);}
  const {code=null,message=null}=event;
  if(FATAL.includes(code))this.#retire();
  this.#end(job,{status:event.type,code,message,event,result:event.result??null});
 }
 #cancel(job){
  if(job.state==='waiting'){
   const at=this.#queue.indexOf(job);if(at<0)return false; // Already being dropped by clear().
   this.#queue.splice(at,1);this.#end(job,{status:'cancelled',code:null,message:null});return true;
  }
  if(this.#active!==job||job.state==='stopping')return false;
  job.state='stopping';this.#post({type:'cancel',runId:job.id});
  // A single fit cannot be interrupted, so the worker is ended if it does not answer soon.
  this.#timer(job,this.#budgets.stopGraceMs,()=>this.#break(job,null,null,'cancelled'));
  this.#announce(job);return true;
 }
 /** Work the worker had reported before it was ended. It is checked like any other answer, and dropped if anything is wrong. */
 #salvage(job){
  try{return job.context.checkResult(readMLResult(job.partial),{runId:job.id,resultBytes:job.limits.resultBytes,complete:false});}catch{return null;}
 }
 /** Ends the worker as well as the job. */
 #break(job,code,message,status='failed'){
  this.#retire();job.tracker?.stop();
  this.#end(job,{status,code,message,result:this.#salvage(job)});
 }
 #end(job,{status,code,message,event=null,result=null}){
  clearTimeout(job.timer);job.state='ended';job.partial=null;job.request=null;
  if(this.#active===job)this.#active=null;
  job.settle(Object.freeze({status,code,message,event,result}));
  this.#announce(job);this.#next();this.#rest();
 }
 /** Frees the memory of a worker that nobody is using. */
 #rest(){
  clearTimeout(this.#idle);
  if(this.#worker&&!this.#active&&!this.#models.size)this.#idle=setTimeout(()=>this.#retire(),this.#budgets.idleMs);
 }
 #retire(){
  clearTimeout(this.#idle);
  const worker=this.#worker;this.#worker=null;this.#models.clear();this.#heap=0;
  if(worker){worker.onmessage=worker.onerror=worker.onmessageerror=null;worker.terminate();}
 }
 /**
  * Ends everything and drops all data, without handing back any result. Use it when another project opens.
  * Work that belonged to the last project must not appear in the next one.
  */
 clear(reason='The project was closed'){
  const jobs=[this.#active,...this.#queue].filter(Boolean);
  this.#queue=[];this.#retire();
  for(const job of jobs){job.partial=null;job.tracker?.stop();this.#end(job,{status:'cancelled',code:'ML_LANE_CLOSED',message:reason});}
 }
 /** The same, for good. Used when a person signs out or loses access. */
 close(reason='The session ended'){this.#closed=true;this.clear(reason);}
}
