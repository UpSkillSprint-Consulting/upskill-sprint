// The test page. It uses the real session, worksheet worker, job lane and contracts. Only the model is a test model.
import {WorkspaceSession} from '/pyplot/core/session.mjs';
import {readMLCapabilities} from '/pyplot/core/ml/contracts/capabilities.mjs';
import {emptyLedger,openFinalTest} from '/pyplot/core/ml/contracts/ledger.mjs';
import {splitFingerprint} from '/pyplot/core/ml/contracts/split-plan.mjs';
import {finishResult} from '/pyplot/core/ml/contracts/result.mjs';
import {BUDGETS,RUNTIME_LOCK} from '/pyplot/core/ml/runtime/budgets.mjs';
import {MLJobLane} from '/pyplot/core/ml/runtime/job-lane.mjs';
import {probePolicy} from '/scripts/pyplot-ml-experiments/runtime/policy-probes.mjs';
import {RUNTIME} from '/pyplot/core/ml/runtime/asset-list.mjs';
import {probeManifest,ridgeCost} from './ridge-manifest.mjs';
import {makeSetup,SOURCE} from './setup.mjs';

const manifest=readMLCapabilities(probeManifest(RUNTIME)),fixture=await (await fetch('/tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json')).json();
const FOLDER='/pyplot/core/ml/runtime/',now=()=>performance.now(),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const setup=options=>makeSetup(fixture,options),source=SOURCE;
let role='administrator',session,lane,jobs=[],notes=null,workers=0,onStep=()=>{};
function open({worker='probe',budgets={},blocked=false}={}){
 session?.dispose();role='administrator';workers=0;jobs=[];notes=null;onStep=()=>{};
 session=new WorkspaceSession({verify:async()=>{if(role==='offline')throw new TypeError('Failed to fetch');return {data:role};},mlFactory:({gate})=>lane=new MLJobLane({manifest,gate,cost:ridgeCost,allowWebKit:!blocked,budgets:{...BUDGETS,...budgets},
  createWorker(){workers++;return new Worker(FOLDER+worker+'.worker.mjs',{type:'module'});},onChange:job=>{jobs.push([job.id,job.state,job.stage,job.progress?.done??null,Math.round(now())]);if(job.progress?.warnings.length)notes=job.progress.warnings.map(item=>[item.code,item.message]);onStep(job);}})});
 return session.update({id:'admin-a'});
}
const short=outcome=>({status:outcome.status,code:outcome.code,message:outcome.message,trials:outcome.result?.trials.length??null,state:outcome.result?.state??null});
let runs=0;
/** Every job gets its own name. */
const start=(options={})=>session.runML(setup({runId:`${options.name??'probe'}-${++runs}`,...options}));
const until=async(check,limit=60000)=>{for(const end=now()+limit;now()<end;await wait(10))if(check())return;throw Error('Nothing happened in time');};
/** Longest time the page could not respond while something ran. */
async function watched(action){let last=now(),longest=0;const timer=setInterval(()=>{const time=now();longest=Math.max(longest,time-last-10);last=time;},10);try{return [await action(),Math.round(longest)];}finally{clearInterval(timer);}}
const difference=(expected,actual)=>{if(expected.length!==actual.length)throw Error('Different lengths');return Math.max(...expected.map((value,index)=>Math.abs(value-actual[index])/Math.max(1,Math.abs(value))));};
const register=()=>session.request('register',{registrationKey:'ml_runtime_check_01',input:{name:'Sheet',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:Array.from({length:5000},(_,row)=>[row])}});

const readSheet=async sheet=>(await session.request('projectNumeric',{datasetId:sheet.id,version:1,columnIds:[sheet.columns[0].id]})).columns[0].values.length;
/** A job that is inside one long fit, after its first combination. */
async function stuck(fault){const job=start({name:fault});await until(()=>job.progress?.stage==='folds'&&job.progress.done===4);await wait(300);return job;}
/** Milliseconds from `begin` until the browser has really ended every ML worker, or null if one is still there after `limit`. */
const workerGone=(begin,limit)=>navigator.locks.request(RUNTIME_LOCK,{signal:AbortSignal.timeout(limit)},()=>Math.round(now()-begin)).catch(()=>null);

const scenarios={
 /** What a person gets: in WebKit, no job starts and no worker is made. */
 async product(){await open({blocked:true});let refused=null,status=null;try{status=(await start().done).status;}catch(error){refused=error.code;}return {refused,status,workers};},
 /** The real path from checked data to a final test, against ordinary Python. */
 async parity(){
  await open();const input=setup(),begin=now(),job=session.runML(input),outcome=await job.done,readyMs=Math.round(jobs.find(item=>item[1]==='running')[4]-begin),totalMs=Math.round(now()-begin);
  if(outcome.status!=='completed')return short(outcome);
  const {result}=outcome,folds=result.predictions[0],held={source,config:job.context.hashes.config,split:splitFingerprint(input.split),testRows:job.context.testRows};
  const ledger=openFinalTest(emptyLedger(),{at:new Date().toISOString(),...held,modelId:result.modelId,confirmed:'unused'});
  const ask=runId=>session.finalTestML({runId,result,context:job.context,ledger,limits:input.limits}).done;
  const tested=await ask('final-1'),finished=finishResult(result,{ledger,event:tested.event,context:job.context,finishedAt:new Date().toISOString()});
  const again=await ask('final-2'),scores=Object.fromEntries(tested.event.scores.map(item=>[item.measure,item.score.value]));
  return {status:outcome.status,readyMs,totalMs,heapBytes:lane.heapBytes,
   foldScores:difference(fixture.trials.flatMap(item=>item.folds),result.trials.flatMap(item=>item.folds.map(fold=>fold.value))),
   alphas:difference(fixture.trials.map(item=>item.alpha),result.trials.map(item=>item.settings.model.alpha)),selected:result.selected,
   foldPredictions:difference(fixture.foldPredictions,folds.predicted),rows:difference(fixture.split.train,folds.rows),features:result.features.map(item=>item.name),
   finalScores:difference(['rmse','mae','r2'].map(key=>fixture.finalTest[key]),['rmse','mae','r2'].map(key=>scores[key])),finalPredictions:difference(fixture.finalTest.predicted,tested.event.predictions.predicted),
   ledger:finished.ledger.entries.map(item=>item.event),state:finished.result.state,secondFinalTest:short(again)};
 },
 /** Reuse, memory and speed with one worker. */
 async repeat({runs}){
  const heap=[],times=[];await open();
  for(let index=0;index<runs;index++){const begin=now(),outcome=await start({runId:'repeat-'+index}).done;if(outcome.status!=='completed')return short(outcome);times.push(Math.round(now()-begin));heap.push(lane.heapBytes);}
  return {workers,times,heap};
 },
 async large(){
  await open();await start().done;const input=setup({name:'large',size:10000,width:28,candidates:2});
  const [value,stall]=await watched(async()=>{const begin=now(),job=session.runML(input),sentMs=Math.round(now()-begin),outcome=await job.done;return {...short(outcome),sentMs,totalMs:Math.round(now()-begin)};});
  return {...value,longestPageStallMs:stall};
 },
 /** The worksheet keeps working while a model trains, and after the ML worker is given up. */
 async worksheet(){
  await open({worker:'faults'});const sheet=await register(),job=await stuck('stall'),read=()=>readSheet(sheet),begin=now(),during=await read(),duringMs=Math.round(now()-begin);
  job.cancel();const outcome=await job.done,after=await read();
  return {during,duringMs,...short(outcome),after,datasets:(await session.request('list')).datasets.length,state:session.state};
 },
 async politeStop(){
  await open({worker:'faults'});const job=start({name:'slow'});await until(()=>job.progress?.stage==='folds'&&job.progress.done===6);
  const estimate=job.timeLeft,begin=now();job.cancel();const outcome=await job.done,stoppedMs=Math.round(now()-begin),next=await start().done;
  return {...short(outcome),stoppedMs,estimate,next:short(next),workers};
 },
 /** Three different times: when the page accepts the stop, when the job is over, and when the worker is really gone. Null means it was still there. */
 async forcedStop({fault}){
  await open({worker:'faults'});const job=await stuck(fault),begin=now();
  job.cancel();const acceptedMs=Math.round(now()-begin),state=job.state,outcome=await job.done,overMs=Math.round(now()-begin),workerGoneMs=await workerGone(begin,30000);
  const again=now(),next=await start().done;
  return {...short(outcome),stateAfterStop:state,acceptedMs,overMs,workerGoneMs,next:short(next),nextMs:Math.round(now()-again),workers};
 },
 /** Another person signs in while the old worker is still busy. The new one must wait for it, or be refused. */
 async newSession({fault,how}){
  await open({worker:'faults'});await stuck(fault);const old=session,begin=now();
  if(how==='sign-in'){await session.update(null);await session.update({id:'admin-b'});}
  else if(how==='account')await session.update({id:'admin-b'});
  else if(how==='project')session.clearML();
  else{old.dispose();await open({worker:'faults'});}
  const gone=workerGone(begin,100000),job=start(),outcome=await job.done,ended=await gone;
  // The new runtime reports its first loaded file only after it holds the lock.
  const first=jobs.find(item=>item[0]===job.id&&item[2]==='loading'&&item[3]>0);
  return {next:short(outcome),workerGoneMs:ended,runtimeStartedMs:first?Math.round(first[4]-begin):null};
 },
 async leaveEndless(){await open({worker:'faults'});const job=await stuck('stall');job.cancel();return short(await job.done);},
 async afterReload(){await open();const begin=now(),outcome=await start().done;return {...short(outcome),ms:Math.round(now()-begin)};},
 async timeLimit(){
  await open({worker:'faults'});await start().done;
  const timed=async options=>{const begin=now(),outcome=await start(options).done;return {...short(outcome),ms:Math.round(now()-begin)};};
  const slow=await timed({name:'slow',seconds:3}),kept=workers;
  return {slow,workersAfterSlow:kept,early:await timed({name:'early',seconds:2}),workers};
 },
 async stallLimit(){await open({worker:'faults'});await start().done;const begin=now(),outcome=await start({name:'stall',seconds:2}).done;return {...short(outcome),ms:Math.round(now()-begin),next:short(await start().done)};},
 async memory(){
  await open({worker:'faults'});const begin=now(),job=start({name:'memory'});
  const outcome=await job.done,megabytes=notes?Number(notes[0][1]):null;return {...short(outcome),megabytes,tookMs:Math.round(now()-begin),next:short(await start().done),workers};
 },
 async crash(){await open({worker:'faults'});const outcome=await start({name:'crash'}).done;return {...short(outcome),next:short(await start().done),workers};},
 async wrongAnswers(){
  await open({worker:'faults'});const values=short(await start({name:'wrong-values'}).done),winner=short(await start({name:'wrong-winner'}).done);
  return {values,winner,next:short(await start().done)};
 },
 /** A stop during the final fit: the combinations are kept, but no model is chosen, and the worker holds none. */
 async lateStop(){
  await open({worker:'faults'});const seen=[];
  for(const [name,stage,done] of [['slow','folds',16],['slow','final-fit',1],['slow-finish','final-fit',1]]){
   // Stopped in the same moment that the page hears of this step, so the job cannot end first.
   let accepted=null;onStep=job=>{if(accepted===null&&job.progress?.stage===stage&&job.progress.done===done)accepted=job.cancel();};const outcome=await start({name}).done;onStep=()=>{};seen.push({accepted,...short(outcome),selected:outcome.result?.selected??null});
  }
  return {seen,next:short(await start().done),workers};
 },
 /** Signing out, losing the role and opening another project, each in the middle of a fit. */
 async revoke({how}){
  await open({worker:'faults'});const job=start({name:'slow'}),waiting=start();await until(()=>job.progress?.stage==='folds'&&job.progress.done===5);
  const own=lane,begin=now();
  if(how==='sign-out')await session.update(null);else if(how==='role'){role='registered';await session.update({id:'admin-a'});}else session.clearML();
  const answer=short(await job.done),endedMs=Math.round(now()-begin),second=short(await waiting.done);
  let after;try{after=short(await start().done);}catch(error){after={refused:error.code};}
  return {answer,second,endedMs,laneClosed:own.closed,state:session.state,after};
 },
 /** A lost connection locks the workspace: no answer comes out, nothing new goes in, and a waiting job does not start. */
 async locked(){
  await open({worker:'faults'});const job=start({name:'slow'}),waiting=start(),own=lane;await until(()=>job.progress?.stage==='folds');
  role='offline';await session.update({id:'admin-a'});let handed=false;job.done.then(()=>{handed=true;});
  const state=session.state;await until(()=>job.state==='ended');await wait(300);
  const attempt=action=>{try{action();return 'accepted';}catch(error){return error.code;}},input=setup({runId:'kept-handle'});
  const locked={state,handed,waiting:waiting.state,session:attempt(()=>start()),keptLane:attempt(()=>own.run(input))};
  role='administrator';await session.update({id:'admin-a'});return {...locked,answer:short(await job.done),second:short(await waiting.done)};
 },
 async files({mode}){
  await fetch('/__mode?'+mode);await open();const bad=short(await start().done),sheet=(await session.request('list')).datasets.length,reads=await (await fetch('/__reads')).json();
  await fetch('/__mode?ok');const good=short(await start().done);return {bad,reads,worksheetStillWorks:sheet===0,good,workers};
 },
 async network(){
  await open({worker:'faults'});const outcome=short(await start({name:'network'}).done);return {...outcome,answers:Object.fromEntries(notes??[])};
 },
 policyPage:args=>probePolicy(args),
 policyWorker:({folder,...args})=>new Promise((resolve,reject)=>{const worker=new Worker(folder+'policy.worker.mjs',{type:'module'});worker.onmessage=({data})=>{worker.terminate();resolve(data);};worker.onerror=event=>{worker.terminate();reject(Error(event.message||'failed'));};worker.postMessage(args);}),
 async recycle(){
  await open({budgets:{recycleBytes:1}});const first=await start().done,held=session.holdsML(first.result.modelId),second=await start().done;
  return {held,heldAfter:session.holdsML(first.result.modelId),second:short(second),workers};
 },
 /** One job of more than ten minutes, while the worksheet is read every five seconds. */
 async endurance({stepMs}){
  await open({worker:'faults'});const sheet=await register(),reads=[],begin=now(),job=start({name:'steady-'+stepMs,candidates:100,seconds:1500});let over=false;job.done.then(()=>{over=true;});
  const [outcome,longestPageStallMs]=await watched(async()=>{
   while(!over){const from=now(),rows=await readSheet(sheet);if(rows!==5000)throw Error('The worksheet changed');reads.push(Math.round(now()-from));await Promise.race([job.done,wait(5000)]);}
   return job.done;
  });
  return {...short(outcome),seconds:Math.round((now()-begin)/1000),sheetReads:reads.length,slowestSheetReadMs:Math.max(...reads),longestPageStallMs,heapBytes:lane.heapBytes,workers};
 }
};
const answers=new Map();let next=0;
globalThis.spike={
 begin(name,args={}){const id=++next;answers.set(id,null);scenarios[name](args).then(value=>answers.set(id,{value}),error=>answers.set(id,{code:error.code??'ERROR',message:String(error.stack??error.message)}));return id;},
 poll:id=>JSON.stringify(answers.get(id)??null)
};
document.title='ready';
