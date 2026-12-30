// The test page. It uses the real session, worksheet worker, job lane and contracts. Only the model is a test model.
import {WorkspaceSession} from '/pyplot/core/session.mjs';
import {readMLCapabilities} from '/pyplot/core/ml/contracts/capabilities.mjs';
import {emptyLedger,openFinalTest} from '/pyplot/core/ml/contracts/ledger.mjs';
import {splitFingerprint} from '/pyplot/core/ml/contracts/split-plan.mjs';
import {finishResult} from '/pyplot/core/ml/contracts/result.mjs';
import {BUDGETS} from '/pyplot/core/ml/runtime/budgets.mjs';
import {MLJobLane} from '/pyplot/core/ml/runtime/job-lane.mjs';
import {probePolicy} from '/scripts/pyplot-ml-experiments/runtime/policy-probes.mjs';
import {RUNTIME} from '/pyplot/core/ml/runtime/asset-list.mjs';
import {probeManifest} from './ridge-manifest.mjs';
import {makeSetup,SOURCE} from './setup.mjs';

const manifest=readMLCapabilities(probeManifest(RUNTIME)),fixture=await (await fetch('/tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json')).json();
const FOLDER='/pyplot/core/ml/runtime/',now=()=>performance.now(),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const setup=options=>makeSetup(fixture,options),source=SOURCE;
let role='administrator',session,lane,jobs=[],workers=0;
function open({worker='probe',budgets={}}={}){
 session?.dispose();role='administrator';workers=0;jobs=[];
 session=new WorkspaceSession({verify:async()=>{if(role==='offline')throw new TypeError('Failed to fetch');return {data:role};},mlFactory:()=>lane=new MLJobLane({manifest,budgets:{...BUDGETS,...budgets},
  createWorker:name=>{workers++;return new Worker(FOLDER+worker+'.worker.mjs',{type:'module',name});},onChange:job=>jobs.push([job.id,job.state,job.stage,job.progress?.done??null,Math.round(now())])})});
 return session.update({id:'admin-a'});
}
const short=outcome=>({status:outcome.status,code:outcome.code,message:outcome.message,trials:outcome.result?.trials.length??null,state:outcome.result?.state??null});
const start=options=>session.startML(lane=>lane.run(setup(options)));
const until=async(check,limit=60000)=>{for(const end=now()+limit;now()<end;await wait(10))if(check())return;throw Error('Nothing happened in time');};
/** Longest time the page could not respond while something ran. */
async function watched(action){let last=now(),longest=0;const timer=setInterval(()=>{const time=now();longest=Math.max(longest,time-last-10);last=time;},10);try{return [await action(),Math.round(longest)];}finally{clearInterval(timer);}}
const difference=(expected,actual)=>{if(expected.length!==actual.length)throw Error('Different lengths');return Math.max(...expected.map((value,index)=>Math.abs(value-actual[index])/Math.max(1,Math.abs(value))));};
const register=()=>session.request('register',{registrationKey:'ml_runtime_check_01',input:{name:'Sheet',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:Array.from({length:5000},(_,row)=>[row])}});

const scenarios={
 /** The real path from checked data to a final test, against ordinary Python. */
 async parity(){
  await open();const input=setup(),begin=now(),{job,done}=session.startML(lane=>lane.run(input)),outcome=await done,readyMs=Math.round(jobs.find(item=>item[1]==='running')[4]-begin),totalMs=Math.round(now()-begin);
  if(outcome.status!=='completed')return short(outcome);
  const {result}=outcome,folds=result.predictions[0],held={source,config:job.context.hashes.config,split:splitFingerprint(input.split),testRows:job.context.testRows};
  const ledger=openFinalTest(emptyLedger(),{at:new Date().toISOString(),...held,modelId:result.modelId,confirmed:'unused'});
  const ask=runId=>session.startML(lane=>lane.finalTest({runId,result,context:job.context,ledger,limits:input.limits})).done;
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
  const [value,stall]=await watched(async()=>{const begin=now(),job=session.startML(lane=>lane.run(input)),sentMs=Math.round(now()-begin),outcome=await job.done;return {...short(outcome),sentMs,totalMs:Math.round(now()-begin)};});
  return {...value,longestPageStallMs:stall};
 },
 /** The worksheet keeps working while a model trains, and after the ML worker is ended. */
 async worksheet(){
  await open({worker:'faults'});const sheet=await register();const {job,done}=start({name:'stall'});
  await until(()=>job.progress?.stage==='folds'&&job.progress.done===4);await wait(300);
  const read=()=>session.request('projectNumeric',{datasetId:sheet.id,version:1,columnIds:[sheet.columns[0].id]}),begin=now(),during=(await read()).columns[0].values.length,duringMs=Math.round(now()-begin);
  job.cancel();const outcome=await done,after=(await read()).columns[0].values.length;
  return {during,duringMs,...short(outcome),after,datasets:(await session.request('list')).datasets.length,state:session.state};
 },
 async politeStop(){
  await open({worker:'faults'});const {job,done}=start({name:'slow'});await until(()=>job.progress?.stage==='folds'&&job.progress.done===6);
  const estimate=job.timeLeft,begin=now();job.cancel();const outcome=await done,stoppedMs=Math.round(now()-begin),next=await start({name:'probe'}).done;
  return {...short(outcome),stoppedMs,estimate,next:short(next),workers};
 },
 /** A fit that never ends: the worker is ended, finished work is kept, and the next runtime waits its turn. */
 async forcedStop({fault}){
  await open({worker:'faults'});const {job,done}=start({name:fault});await until(()=>job.progress?.stage==='folds'&&job.progress.done===4);await wait(300);
  const begin=now();job.cancel();const outcome=await done,stoppedMs=Math.round(now()-begin),again=now(),next=start({name:'probe'}),result=await next.done,nextMs=Math.round(now()-again);
  const first=jobs.find(item=>item[0]==='probe-run'&&item[1]==='starting'&&item[3]>0);
  return {...short(outcome),stoppedMs,waitedForOldWorkerMs:first?Math.round(first[4]-again):null,nextMs,next:short(result),workers};
 },
 async timeLimit(){
  await open({worker:'faults'});await start().done;
  const slow=short(await start({name:'slow',seconds:3}).done),kept=workers,begin=now(),stall=short(await start({name:'stall',seconds:2}).done);
  return {slow,workersAfterSlow:kept,stall,stallMs:Math.round(now()-begin),next:short(await start().done)};
 },
 async memory(){
  await open({worker:'faults'});const begin=now(),outcome=await start({name:'memory'}).done,tookMs=Math.round(now()-begin);
  return {...short(outcome),tookMs,next:short(await start().done),workers};
 },
 async crash(){await open({worker:'faults'});const outcome=await start({name:'crash'}).done;return {...short(outcome),next:short(await start().done),workers};},
 async wrongAnswers(){
  await open({worker:'faults'});const values=short(await start({name:'wrong-values'}).done),winner=short(await start({name:'wrong-winner'}).done);
  return {values,winner,next:short(await start().done)};
 },
 /** Signing out, losing the role and opening another project, each in the middle of a fit. */
 async revoke({how}){
  await open({worker:'faults'});const {job,done}=start({name:'slow'}),waiting=start({name:'probe'});await until(()=>job.progress?.stage==='folds'&&job.progress.done===5);
  const own=lane,begin=now(),outcome=done.then(short,error=>({refused:error.code}));
  if(how==='sign-out')await session.update(null);else if(how==='role'){role='registered';await session.update({id:'admin-a'});}else own.clear();
  const answer=await outcome,second=await waiting.done.then(short,error=>({refused:error.code})),raw=await job.done;
  let after=null;try{const next=await start().done;after=short(next);}catch(error){after={refused:error.code};}
  return {answer,second,endedMs:Math.round(now()-begin),keptResult:raw.result,laneClosed:own.closed,state:session.state,after};
 },
 /** A lost connection locks the workspace. The answer is held back until the check passes. */
 async locked(){
  await open({worker:'faults'});const {job,done}=start({name:'slow'});await until(()=>job.progress?.stage==='folds');
  role='offline';await session.update({id:'admin-a'});let handed=false;done.then(()=>{handed=true;},()=>{});
  const state=session.state;await job.done;await wait(200);const held=!handed;let refused=null;try{start();}catch(error){refused=error.code;}
  role='administrator';await session.update({id:'admin-a'});return {state,held,refused,after:short(await done)};
 },
 async files({mode}){
  await fetch('/__mode?'+mode);await open();const bad=short(await start().done),sheet=(await session.request('list')).datasets.length;
  await fetch('/__mode?ok');const good=short(await start({runId:'after'}).done);return {bad,worksheetStillWorks:sheet===0,good,workers};
 },
 async network(){
  await open({worker:'faults'});let answers=null;const {job,done}=start({name:'network'});
  until(()=>job.progress?.warnings.length).then(()=>{answers=Object.fromEntries(job.progress.warnings.map(item=>[item.code,item.message]));},()=>{});
  const outcome=short(await done);return {...outcome,answers};
 },
 policyPage:args=>probePolicy(args),
 policyWorker:({folder,...args})=>new Promise((resolve,reject)=>{const worker=new Worker(folder+'policy.worker.mjs',{type:'module'});worker.onmessage=({data})=>{worker.terminate();resolve(data);};worker.onerror=event=>{worker.terminate();reject(Error(event.message||'failed'));};worker.postMessage(args);}),
 async recycle(){
  await open({budgets:{recycleBytes:1}});const first=await start({runId:'one'}).done,held=lane.holds(first.result.modelId),second=await start({runId:'two'}).done;
  return {held,heldAfter:lane.holds(first.result.modelId),second:short(second),workers};
 },
 async finish(){session?.dispose();return {state:session?.state};}
};
const answers=new Map();let next=0;
globalThis.spike={
 begin(name,args={}){const id=++next;answers.set(id,null);scenarios[name](args).then(value=>answers.set(id,{value}),error=>answers.set(id,{code:error.code??'ERROR',message:String(error.stack??error.message)}));return id;},
 poll:id=>JSON.stringify(answers.get(id)??null)
};
document.title='ready';
