// The test page of the base regression engine: a real session, a real worksheet, PyPlot's own split, the real worker, and a real final test.
import {DatasetWorkerClient} from '/pyplot/core/worker-client.mjs';
import {WorkspaceSession} from '/pyplot/core/session.mjs';
import {readMLCapabilities} from '/pyplot/core/ml/contracts/capabilities.mjs';
import {emptyLedger,openFinalTest} from '/pyplot/core/ml/contracts/ledger.mjs';
import {splitFingerprint} from '/pyplot/core/ml/contracts/split-plan.mjs';
import {RUNTIME} from '/pyplot/core/ml/runtime/asset-list.mjs';
import {BUDGETS} from '/pyplot/core/ml/runtime/budgets.mjs';
import {MLJobLane} from '/pyplot/core/ml/runtime/job-lane.mjs';
import {regressionCost,regressionManifest} from '/pyplot/core/ml/slices/regression-base/engine/methods.mjs';
import {enter,prepare,step} from './sheets.mjs';

const get=async name=>(await fetch('/tests/fixtures/pyplot-reference/ml/regression-base/'+name)).json(),given=await get('cases.json'),{answers}=await get('reference.json');
const manifest=readMLCapabilities(regressionManifest(RUNTIME)),limits={seconds:300,resultBytes:4e6},MEASURES=['rmse','mae','r2'],now=()=>performance.now();
let lane=null,workers=0,times=[];
async function open(){
 workers=0;const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:options=>new DatasetWorkerClient({...options,workerFactory:()=>new Worker('/pyplot/core/ml/integration/worksheet-entry.mjs',{type:'module'})}),
  // The engine is checked in WebKit too. The product still refuses ML jobs there.
  mlFactory:({gate})=>lane=new MLJobLane({manifest,gate,cost:regressionCost,allowWebKit:true,budgets:BUDGETS,onChange:job=>times.push([job.stage,job.progress?.done??0,now()]),createWorker(){workers++;return new Worker('/pyplot/core/ml/runtime/base.worker.mjs',{type:'module'});}})});
 await session.update({id:'admin-a'});return {session,ask:(...args)=>session.request(...args)};
}
const difference=(expected,actual)=>{if(expected.length!==actual.length)throw Error('Different lengths');return Math.max(0,...expected.map((value,index)=>Math.abs(value-actual[index])/Math.max(1,Math.abs(value))));};
const byName=(text,ids)=>Object.entries(ids).reduce((found,[name,id])=>found===id?name:found.startsWith(id+': ')||found.startsWith(id+' = ')?name+found.slice(id.length):found,text);
let runs=0;
async function train(session,input,more={}){const job=session.runML({runId:'run-'+ ++runs,...input,limits,...more}),outcome=await job.done;return {job,outcome};}
async function finalTest(session,input,{job,outcome:{result}}){
 const ledger=openFinalTest(emptyLedger(),{at:new Date().toISOString(),source:input.config.source,config:job.context.hashes.config,split:splitFingerprint(input.split),testRows:job.context.testRows,modelId:result.modelId,confirmed:'unused'});
 return session.finalTestML({runId:'final-'+runs,result,context:job.context,ledger,limits}).done;
}
const short=({status,code,message,result})=>({status,code,message,state:result?.state??null,trials:result?.trials.length??null});
const caseOf=name=>given.cases.find(item=>item.name===name);
/** What a run says without its name, time and model. */
const plain=({trials,features,featuresTotal,predictions,warnings})=>JSON.stringify([trials.map(({seconds:_,...item})=>item),features,featuresTotal,predictions,warnings]);
/** A large, made-up worksheet with `numbers` number columns and `names` category columns of `levels` values each. */
function wide(rows,numbers,names,levels){
 const noise=(row,column)=>((Math.imul(row*7919+column*104729+1,2654435761)>>>0)%100003)/100003;
 return {columns:[['heat','text'],...Array.from({length:numbers},(_,index)=>['n'+index,'number']),...Array.from({length:names},(_,index)=>['c'+index,'text']),['strength','number']],
  rows:Array.from({length:rows},(_,row)=>['H'+(row>>3),...Array.from({length:numbers},(_,column)=>noise(row,column)),...Array.from({length:names},(_,column)=>'v'+Math.floor(noise(row,column+500)*levels)),100+10*noise(row,0)+noise(row,999)])};
}
const wideCase=(numbers,names,model,settings)=>({name:'wide',predictors:[...Array.from({length:numbers},(_,index)=>['n'+index,'numeric']),...Array.from({length:names},(_,index)=>['c'+index,'category'])],
 numeric:numbers?[step('fill','fill-number',{strategy:'median'}),step('scale','standardize')]:[],category:names?[step('blank','fill-category'),step('encode','one-hot',{minRows:1})]:[],model:step('model',model,settings),measure:'rmse'});
const scenarios={
 /** Every case against plain numpy: fold scores, fold predictions, the final test and the names of the columns. */
 async answers(){
  const {session,ask}=await open(),sheets={},found={};for(const [name,sheet] of Object.entries(given.sheets))sheets[name]=await enter(ask,sheet);
  for(const item of given.cases){
   const entered=sheets[item.sheet],input=await prepare(ask,item,entered),stored=given.splits[item.sheet],same=JSON.stringify([[...input.split.holdout.train],[...input.split.holdout.test],input.split.folds.map(fold=>[[...fold.train],[...fold.check]])])===JSON.stringify([stored.train,stored.test,stored.folds.map(fold=>[fold.train,fold.check])]);
   const done=await train(session,input);if(done.outcome.status!=='completed'){found[item.name]=short(done.outcome);continue;}
   const {result}=done.outcome,known=answers[item.name],tested=await finalTest(session,input,done);if(tested.status!=='tested'){found[item.name]=short(tested);continue;}
   const scores=Object.fromEntries(tested.event.scores.map(score=>[score.measure,score.score.value]));
   found[item.name]={sameSplit:same,folds:difference(known.folds,result.trials[0].folds.map(fold=>fold.value)),foldPredictions:difference(known.foldPredictions,result.predictions[0].predicted),
    final:difference(MEASURES.map(key=>known.finalTest[key]),MEASURES.map(key=>scores[key])),finalPredictions:difference(known.finalTest.predicted,tested.event.predictions.predicted),
    features:JSON.stringify(result.features.map(feature=>byName(feature.name,entered.ids)).sort())===JSON.stringify([...known.features].sort())&&result.featuresTotal===known.features.length,warnings:result.warnings.map(warning=>warning.code)};
  }
  const value={cases:found,workers,heap:lane.heapBytes};session.dispose();return value;
 },
 /** Other values in the held-back rows, in the target and in every predictor, change nothing before the final test, and do change the final test. */
 async sealed(){
  const {session,ask}=await open(),sheet=given.sheets.steel,test=new Set(given.splits.steel.test),other={...sheet,rows:sheet.rows.map((row,index)=>test.has(index)?[row[0],9,-5e5,77,1e4,1,-3,row[7]===null?null:'Line 99','Never seen',1e6+index]:row)},out=[];
  for(const name of ['linear-all','ridge-rare-mean-unscaled','baseline-median']){
   const seen=[];for(const rows of [sheet,other]){const entered=await enter(ask,rows),input=await prepare(ask,caseOf(name),entered),done=await train(session,input);if(done.outcome.status!=='completed')return short(done.outcome);
    const hidden=[...input.split.holdout.test].every(row=>test.has(row)),tested=await finalTest(session,input,done);seen.push({ids:entered.ids,hidden,text:plain(done.outcome.result),rmse:tested.event?.scores[0].score.value});}
   const [one,two]=seen,named=item=>Object.entries(item.ids).reduce((text,[label,id])=>text.replaceAll(id,'<'+label+'>'),item.text);out.push({name,hidden:one.hidden&&two.hidden,same:named(one)===named(two),finalDiffers:Math.abs(one.rmse-two.rmse)>1000});
  }
  session.dispose();return out;
 },
 /** The largest tables that are allowed: the real memory and time must stay below the estimate that lets a job start. */
 async large(){
  const {session,ask}=await open(),out=[];
  await train(session,await prepare(ask,caseOf('baseline-mean'),await enter(ask,given.sheets.steel)));
  for(const [rows,numbers,names,levels,model,settings] of [[10000,28,0,0,'linear',{}],[10000,20,2,31,'ridge',{alpha:1}],[2000,8,8,51,'linear',{}],[2000,8,8,51,'ridge',{alpha:1}],[1000,4,16,55,'linear',{}]]){
   const input=await prepare(ask,wideCase(numbers,names,model,settings),await enter(ask,wide(rows,numbers,names,levels))),cost=regressionCost(input),before=lane.heapBytes;times=[];
   const {outcome}=await train(session,input);if(outcome.status!=='completed'){out.push({rows,model,...short(outcome)});continue;}
   const steps=times.filter(([stage])=>['preparing','folds','final-fit'].includes(stage)),longest=Math.max(...steps.slice(1).map((item,index)=>item[2]-steps[index][2]))/1000;
   out.push({rows,model,columns:outcome.result.featuresTotal,grewMB:Math.round((lane.heapBytes-before)/1048576),allowedMB:Math.round(cost.peakBytes/1048576),longestSeconds:Math.round(longest*100)/100,allowedSeconds:Math.round(cost.stepSeconds*100)/100});
  }
  const value={out,workers,heapMB:Math.round(lane.heapBytes/1048576)};session.dispose();return value;
 },
 /** What cannot be worked out is refused with a plain message that holds no value of the worksheet, and the next job works. */
 async refusals(){
  const {session,ask}=await open(),sheet=given.sheets.steel,item=caseOf('ridge-all'),out={},edit=change=>({...sheet,rows:sheet.rows.map((row,index)=>change([...row],index))});
  const ask1=async(name,rows,use,more)=>{out[name]=short((await train(session,await prepare(ask,use,await enter(ask,rows)),more)).outcome);};
  const check=new Set(given.splits.steel.folds[2].check);
  await ask1('sameTarget',edit((row,index)=>{if(check.has(index))row[9]=500;return row;}),{...item,measure:'r2'});
  await ask1('hugeTarget',edit((row,index)=>{row[9]=(index%2?1:-1)*1.2345e200;return row;}),item);
  await ask1('hugePredictor',edit((row,index)=>{row[1]=(index%2?1:-1)*1.2345e307;return row;}),{...item,numeric:[item.numeric[0]]});
  await ask1('tooManyColumns',wide(4000,0,3,90),wideCase(0,3,'ridge',{alpha:1}));
  await ask1('next',sheet,item);
  const entered=await enter(ask,edit((row,index)=>{if(given.splits.steel.test.includes(index))row[9]=500;return row;})),input=await prepare(ask,item,entered),tested=await finalTest(session,input,await train(session,input));out.finalScores=tested.event.scores.map(({measure,score})=>[measure,score.value===null?score.reason:typeof score.value]);
  session.dispose();return {...out,workers};
 },
 /** A stop between folds gives no model and no half-finished numbers. The next run is as good as new, and many runs do not fill the memory. */
 async stopped(){
  const {session,ask}=await open(),input=await prepare(ask,caseOf('linear-all'),await enter(ask,given.sheets.steel)),large=await prepare(ask,wideCase(8,8,'linear',{}),await enter(ask,wide(2000,8,8,51)));
  const copy=value=>structuredClone(value),first=plain((await train(session,copy(input))).outcome.result),job=session.runML({runId:'stop-me',...large,limits});
  for(const end=now()+60000;now()<end&&!(job.progress?.stage==='folds'&&job.progress.done===1);)await new Promise(resolve=>setTimeout(resolve,1));
  job.cancel();const stop=short(await job.done),heaps=[];for(let index=0;index<12;index++){const {outcome}=await train(session,copy(input));if(plain(outcome.result)!==first)return {different:index};heaps.push(lane.heapBytes);}
  const value={stop,same:true,grew:heaps.at(-1)-heaps[1],workers};session.dispose();return value;
 }
};
const done=new Map();let next=0;
globalThis.spike={begin(name,args={}){const id=++next;done.set(id,null);scenarios[name](args).then(value=>done.set(id,{value}),error=>done.set(id,{code:error.code??'ERROR',message:String(error.stack??error.message)}));return id;},poll:id=>JSON.stringify(done.get(id)??null)};
document.title='ready';
