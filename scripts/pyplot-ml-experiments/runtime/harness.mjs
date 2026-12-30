// Test page. The driver starts a named scenario and polls for its result, so no browser script timeout applies.
import {probePolicy} from './policy-probes.mjs';
const now=()=>performance.now();
let epochs=0;
class Runtime{
 constructor(){
  this.worker=new Worker('./ml-spike.worker.mjs',{type:'module'});this.epoch=++epochs;this.next=0;this.waiting=new Map();
  this.stopped=false;this.lateMessages=0;this.refused=0;
  this.worker.onmessage=event=>this.receive(event);
  this.worker.onerror=event=>this.stop('ML_WORKER_FAILED',event.message);
 }
 /** Accepts an answer only from the live worker, for its own epoch, to a question that is still open. */
 receive({data,isTrusted}){
  if(this.stopped&&isTrusted)this.lateMessages++;
  const job=data?.epoch===this.epoch&&!this.stopped?this.waiting.get(data.id):null;
  if(!job){this.refused++;return;}
  if(data.started){job.started=true;return;}
  this.waiting.delete(data.id);
  if(data.ok)job.resolve(data.value);else job.reject(Object.assign(Error(data.message),{code:data.code}));
 }
 send(action,payload,transfer=[]){
  const id=++this.next;
  return new Promise((resolve,reject)=>{this.waiting.set(id,{resolve,reject,started:false});this.worker.postMessage({id,epoch:this.epoch,action,payload},transfer);});
 }
 stop(code='ML_CANCELLED',message='Cancelled'){this.stopped=true;this.worker.terminate();for(const job of this.waiting.values())job.reject(Object.assign(Error(message),{code}));this.waiting.clear();}
}
const config=await (await fetch('./config.json')).json();
let runtime=null,held=null;
const attempt=promise=>promise.then(value=>({value}),error=>({code:error.code,message:error.message}));
/** Longest time the page could not respond while a job ran. */
async function watched(job){
 let last=now(),longest=0;
 const timer=setInterval(()=>{const time=now();longest=Math.max(longest,time-last-20);last=time;},20);
 try{return {...await job,longestPageStallMs:Math.round(longest)};}finally{clearInterval(timer);}
}
const scenarios={
 async start(){const begin=now();runtime?.stop();runtime=new Runtime();const value=await runtime.send('init',config);return {...value,totalMs:Math.round(now()-begin)};},
 explainPackage:()=>runtime.send('addExplain',config),
 call:({name,args})=>watched(runtime.send('call',{name,args})),
 async transfer({rows,columns}){
  const values=Float64Array.from({length:rows*columns},(_,index)=>index%97);
  const sum=values.reduce((a,b)=>a+b,0),begin=now();
  const result=await runtime.send('receive',{values,rows,columns},[values.buffer]);
  return {...result,roundTripMs:now()-begin,complete:result.sum===sum,sourceReleased:values.length===0};
 },
 /** Stops a fit that is really running, then proves that a replacement runtime still works. */
 async cancel(){
  const job=attempt(runtime.send('call',{name:'fit_case',args:{model:'random-forest-100',rows:10000}}));
  await new Promise(resolve=>setTimeout(resolve,2000));
  const begin=now();runtime.stop();const outcome=await job,acknowledgedMs=now()-begin;
  const restart=await scenarios.start();
  return {code:outcome.code??'FINISHED_BEFORE_CANCEL',acknowledgedMs,readyAgainMs:restart.totalMs};
 },
 /** A separate runtime is given a bad file. The good runtime must survive. */
 async badAsset({mode}){
  const other=new Runtime(),result=await attempt(other.send('init',{...config,base:config.base.replace('/assets/','/'+mode+'/')}));
  other.stop();
  const alive=await runtime.send('call',{name:'group_folds',args:{}});
  return {code:result.code??'LOADED',originalStillWorks:alive.sharedGroups===0};
 },
 pageProbe:()=>probePolicy(config.probes),
 workerProbe:()=>runtime.send('probe',config.probes),
 /** `policy` picks the rules the server gives the control worker. */
 controlProbe:({policy})=>new Promise((resolve,reject)=>{
  const worker=new Worker('./'+policy+'/control.worker.mjs',{type:'module'}),end=action=>value=>{clearTimeout(timer);worker.terminate();action(value);};
  const timer=setTimeout(end(reject),20000,Error('The control worker did not answer'));
  worker.onmessage=({data})=>end(resolve)(data);worker.onerror=event=>end(reject)(Error(event.message||'The control worker failed'));
  worker.postMessage(config.probes);
 }),
 async inline(){return {evalBlocked:!(await probePolicy(config.probes)).eval.ran};},
 async external(){return {blocked:!(await probePolicy(config.probes)).outsideFetch.ran};},
 /** Starts a long fit and proves it is running: the worker took the job and is too busy to answer a ping. */
 async beginBusy(){
  const old=runtime,outcome=attempt(old.send('call',{name:'fit_case',args:{model:'random-forest-100',rows:10000}}));
  let answered=false;
  await new Promise(resolve=>setTimeout(resolve,300));
  const started=[...old.waiting.values()].at(-1)?.started===true;
  attempt(old.send('ping')).then(result=>{answered=result.value==='pong';});
  await new Promise(resolve=>setTimeout(resolve,700));
  held={old,outcome,epoch:old.epoch};
  return {jobStarted:started,workerBusy:!answered,openRequests:old.waiting.size};
 },
 async stopBusy(){
  const {old,outcome}=held,refusedBefore=old.refused,begin=now();
  old.stop();const {code}=await outcome,acknowledgedMs=now()-begin;
  // A forged late answer that matches the stopped worker's own numbers must still be refused.
  old.receive({isTrusted:false,data:{id:1,epoch:old.epoch,ok:true,value:'stale'}});
  return {code:code??'NOT_REJECTED',acknowledgedMs,openRequests:old.waiting.size,forgedAnswerRefused:old.refused===refusedBefore+1};
 },
 async replaceBusy(){
  const {old}=held,lateMessages=old.lateMessages,value=await scenarios.start();
  // An answer carrying the old epoch must not settle a question put to the new worker.
  const question=attempt(runtime.send('ping'));
  runtime.worker.dispatchEvent(new MessageEvent('message',{data:{id:runtime.next,epoch:old.epoch,ok:true,value:'stale'}}));
  return {lateMessages,readyMs:value.totalMs,newEpoch:runtime.epoch>old.epoch,oldEpochRefused:(await question).value==='pong'&&runtime.refused===1};
 },
 async stopRuntime(){runtime.stop();return {};}
};
const jobs=new Map();let next=0;
globalThis.spike={
 begin(name,args={}){const id=++next;jobs.set(id,null);attempt(scenarios[name](args)).then(result=>jobs.set(id,result));return id;},
 poll:id=>JSON.stringify(jobs.get(id)??null)
};
document.title='ready';
