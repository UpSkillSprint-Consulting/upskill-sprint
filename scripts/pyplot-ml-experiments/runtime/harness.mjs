// Test page. The driver starts a named scenario and polls for its result, so no browser script timeout applies.
const now=()=>performance.now();
class Runtime{
 constructor(){
  this.worker=new Worker('./ml-spike.worker.mjs',{type:'module'});this.next=0;this.waiting=new Map();
  this.worker.onmessage=({data})=>{const job=this.waiting.get(data.id);this.waiting.delete(data.id);
   if(data.ok)job?.resolve(data.value);else job?.reject(Object.assign(Error(data.message),{code:data.code}));};
  this.worker.onerror=event=>this.stop('ML_WORKER_FAILED',event.message);
 }
 send(action,payload,transfer=[]){return new Promise((resolve,reject)=>{const id=++this.next;this.waiting.set(id,{resolve,reject});this.worker.postMessage({id,action,payload},transfer);});}
 stop(code='ML_CANCELLED',message='Cancelled'){this.worker.terminate();for(const job of this.waiting.values())job.reject(Object.assign(Error(message),{code}));this.waiting.clear();}
}
const config=await (await fetch('./config.json')).json();
let runtime=null;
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
 /** Waits first: code called directly by a test driver can be exempt from the page's rules. */
 async inline(){await new Promise(resolve=>setTimeout(resolve,10));try{(0,eval)('1');return {evalBlocked:false};}catch{return {evalBlocked:true};}},
 async external(){try{await fetch('https://example.com/');return {blocked:false};}catch{return {blocked:true};}}
};
const jobs=new Map();let next=0;
globalThis.spike={
 begin(name,args={}){const id=++next;jobs.set(id,null);attempt(scenarios[name](args)).then(result=>jobs.set(id,result));return id;},
 poll:id=>JSON.stringify(jobs.get(id)??null)
};
document.title='ready';
