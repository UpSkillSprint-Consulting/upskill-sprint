// The test page of the base regression engine: a real session, a real worksheet, PyPlot's own split, the real worker, and a real final test.
import {DatasetWorkerClient} from '/pyplot/core/worker-client.mjs';
import {WorkspaceSession} from '/pyplot/core/session.mjs';
import {readMLCapabilities} from '/pyplot/core/ml/contracts/capabilities.mjs';
import {emptyLedger,openFinalTest} from '/pyplot/core/ml/contracts/ledger.mjs';
import {finishResult} from '/pyplot/core/ml/contracts/result.mjs';
import {splitFingerprint} from '/pyplot/core/ml/contracts/split-plan.mjs';
import {RUNTIME} from '/pyplot/core/ml/runtime/asset-list.mjs';
import {BUDGETS} from '/pyplot/core/ml/runtime/budgets.mjs';
import {MLJobLane} from '/pyplot/core/ml/runtime/job-lane.mjs';
import {regressionCost,regressionManifest} from '/pyplot/core/ml/slices/regression-base/engine/methods.mjs';
import {finalTestUncertainty} from '/pyplot/core/ml/slices/regression-base/engine/uncertainty.mjs';
import {enter,prepare,scaled,step} from './sheets.mjs';
import {numbersIn} from './watch.mjs';

const get=async name=>(await fetch('/tests/fixtures/pyplot-reference/ml/regression-base/'+name)).json(),given=await get('cases.json'),{answers,scaled:scaledAnswers}=await get('reference.json'),evaluation=await get('evaluation.json'),{answers:evaluated}=await get('evaluation-reference.json');
const manifest=readMLCapabilities(regressionManifest(RUNTIME)),limits={seconds:300,resultBytes:4e6},MEASURES=['rmse','mae','r2'],now=()=>performance.now();
let lane=null,workers=0,times=[];
async function open(query=''){
 workers=0;const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:options=>new DatasetWorkerClient({...options,workerFactory:()=>new Worker('/pyplot/core/ml/integration/worksheet-entry.mjs',{type:'module'})}),
  // The engine is checked in WebKit too. The product still refuses ML jobs there.
  mlFactory:({gate})=>lane=new MLJobLane({manifest,gate,cost:regressionCost,allowWebKit:true,budgets:BUDGETS,onChange:job=>times.push([job.stage,job.progress?.done??0,now()]),createWorker(){workers++;return new Worker('/pyplot/core/ml/runtime/base.worker.mjs'+query,{type:'module'});}})});
 await session.update({id:'admin-a'});return {session,ask:(...args)=>session.request(...args)};
}
const difference=(expected,actual)=>{if(expected.length!==actual.length)throw Error('Different lengths');return Math.max(0,...expected.map((value,index)=>Math.abs(value-actual[index])/Math.max(1,Math.abs(value))));};
const byName=(text,ids)=>Object.entries(ids).reduce((found,[name,id])=>found===id?name:found.startsWith(id+': ')||found.startsWith(id+' = ')?name+found.slice(id.length):found,text);
let runs=0;
async function train(session,input,more={}){const job=session.runML({runId:'run-'+ ++runs,...input,limits,...more}),outcome=await job.done;return {job,outcome};}
async function finalTest(session,input,done){
 const {job,outcome:{result}}=done,ledger=done.ledger=ledgerOf(input,done);
 return session.finalTestML({runId:'final-'+runs,result,context:job.context,ledger,limits}).done;
}
function ledgerOf(input,{job,outcome:{result}}){
 return openFinalTest(emptyLedger(),{at:new Date().toISOString(),source:input.config.source,config:job.context.hashes.config,split:splitFingerprint(input.split),testRows:job.context.testRows,modelId:result.modelId,confirmed:'unused'});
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
 /** Targets that are very small or very large, against exact fractions. Differences count relative to the size of the target. */
 async scales(){
  const {session,ask}=await open(),found={},off=(expected,actual,unit)=>Math.max(...expected.map((value,index)=>Math.abs(value/unit-actual[index]/unit)/Math.max(1,Math.abs(value/unit))));
  for(const item of given.scaled){
   const input=await prepare(ask,item,await enter(ask,scaled(given.sheets.steel,item.scale))),done=await train(session,input);if(done.outcome.status!=='completed'){found[item.name]=short(done.outcome);continue;}
   const {result}=done.outcome,known=scaledAnswers[item.name],tested=await finalTest(session,input,done);if(tested.status!=='tested'){found[item.name]=short(tested);continue;}
   const scores=Object.fromEntries(tested.event.scores.map(({measure,score})=>[measure,score.value])),unit=measure=>measure==='r2'?1:item.scale;
   found[item.name]={folds:off(known.folds,result.trials[0].folds.map(fold=>fold.value),unit(item.measure)),foldPredictions:off(known.foldPredictions,result.predictions[0].predicted,item.scale),final:Math.max(...MEASURES.map(key=>off([known.finalTest[key]],[scores[key]],unit(key)))),finalPredictions:off(known.finalTest.predicted,tested.event.predictions.predicted,item.scale),scores};
  }
  // Nothing but zeros to learn from, and held-back values of 1e-200 and 2e-200. Every prediction is 0, which is far from perfect.
  const held=given.splits.small.test,ask1=async(value,learned=0)=>{const sheet={...given.sheets.small,rows:given.sheets.small.rows.map((row,index)=>[...row.slice(0,-1),held.includes(index)?value(held.indexOf(index)):learned])},input=await prepare(ask,{...caseOf('baseline-mean'),sheet:'small',predictors:[['width','numeric']],category:[]},await enter(ask,sheet)),tested=await finalTest(session,input,await train(session,input));return tested.event.scores.map(({measure,score})=>[measure,score.value,score.reason]);};
  // A predictor in a unit that is 1e130 times as large gives the same answers after scaling.
  const unit=async factor=>{const sheet={...given.sheets.steel,rows:given.sheets.steel.rows.map(row=>[row[0],row[1]*factor,...row.slice(2)])},out=[];for(const name of ['linear-all','ridge-all']){const input=await prepare(ask,caseOf(name),await enter(ask,sheet)),done=await train(session,input),tested=await finalTest(session,input,done);out.push(...done.outcome.result.trials[0].folds.map(fold=>fold.value),...tested.event.scores.map(({score})=>score.value));}return out;};
  const value={units:difference(await unit(1),await unit(1e-130)),found,zeros:await ask1(index=>index%2?2e-200:1e-200),smallest:await ask1(index=>index?0:5e-324),huge:await ask1(index=>index%2?1.5e308:-1.5e308),far:await ask1(index=>index%2?2e-200:1e-200,1),close:await ask1(index=>index%2?1+2**-52:1,1),held:held.length};session.dispose();return value;
 },
 /** Everything that crosses into Python, seen from inside the worker. The held-back rows have targets and predictors that no other row has. */
 async transfers(){
  const channel=new BroadcastChannel('regression-base-watch'),notes=[];channel.onmessage=({data})=>notes.push(data);
  const {session,ask}=await open('?watch'),held=new Set(given.splits.steel.test),sheet={...given.sheets.steel,rows:given.sheets.steel.rows.map((row,index)=>held.has(index)?[row[0],...[1,2,3,4,5,6].map(column=>-(column*1e6+index)-.5),'Line 99','Never seen',1e7+index+.25]:row)},out=[];
  const settle=async count=>{for(const end=now()+10000;now()<end&&notes.length<count;)await new Promise(resolve=>setTimeout(resolve,5));await new Promise(resolve=>setTimeout(resolve,50));};
  // The final test hands over the held-back rows with every column, a blank or unread one as NaN.
  for(const name of ['linear-all','ridge-rare-mean-unscaled','baseline-median']){
   notes.length=0;const input=await prepare(ask,caseOf(name),await enter(ask,sheet)),secret=new Set([...held].flatMap(row=>[...sheet.rows[row].slice(1,7),sheet.rows[row][9]])),done=await train(session,input);if(done.outcome.status!=='completed')return short(done.outcome);
   await settle(8);const before=notes.splice(0),leaks=before.filter(([,args])=>numbersIn(args).some(value=>secret.has(value))).map(([step])=>step),run=before.find(([step])=>step==='Run')[1],floats=bytes=>[...new Float64Array(bytes.slice().buffer)],ids=bytes=>[...new Uint32Array(bytes.slice().buffer)];
   const rows=before.flatMap(([step,args])=>step==='Run'?ids(args.at(-1)):['check','fold','finish'].includes(step)?args.filter(value=>value instanceof Uint8Array).flatMap(ids):[]);
   const tested=await finalTest(session,input,done);await settle(1);const after=notes.splice(0),given1=after[0]?.[1]??[];
   out.push({name,status:tested.status,before:before.map(([step])=>step),leaks,heldRows:rows.filter(row=>held.has(row)).length,rowsInRun:floats(run.at(-2)).length,after:after.map(([step])=>step),finalRows:ids(given1[0]).every(row=>held.has(row))&&ids(given1[0]).length===held.size,finalTargets:floats(given1[2]).every(value=>secret.has(value)),finalCells:floats(given1[1]).filter(value=>secret.has(value)).length});
  }
  channel.close();session.dispose();return {out,train:given.splits.steel.train.length,held:held.size,workers};
 },
 /** Steps may have any allowed name. Nothing but the record of the configuration changes. */
 async stepNames(){
  const {session,ask}=await open(),entered=await enter(ask,given.sheets.steel),item=caseOf('ridge-all'),out=[];let first=null;
  for(const ids of [['fill','scale','blank','encode','model'],['steps','memory','f__x','verbose','transform_input'],['numeric','category','same','step-1','step-0'],['a__b__c','x__','remainder','passthrough','drop']]){
   const rename=(list,from)=>list.map((value,index)=>({...value,id:ids[from+index]})),input=await prepare(ask,{...item,numeric:rename(item.numeric,0),category:rename(item.category,2),model:{...item.model,id:ids[4]}},entered),done=await train(session,input);
   if(done.outcome.status!=='completed'){out.push({ids,...short(done.outcome)});continue;}
   const tested=await finalTest(session,input,done),text=plain(done.outcome.result)+JSON.stringify([tested.event.scores,tested.event.predictions]);first??=text;
   out.push({ids,status:tested.status,same:text===first,kept:JSON.stringify([...input.config.pipeline.numeric,...input.config.pipeline.category,input.config.pipeline.model].map(value=>value.id))===JSON.stringify(ids)});
  }
  session.dispose();return out;
 },
 /** Long values, values that imitate a shortened name, blanks and rare values. What only the held-back rows have must not change any name. */
 async names(){
  const {session,ask}=await open(),held=new Set(given.splits.steel.test),item={...caseOf('linear-all'),predictors:[['line','category'],['grade','category']],numeric:[]},long='L'.repeat(480),out=[];
  const start=given.sheets.steel,base={...start,rows:start.rows.map((row,index)=>{const next=[...row];next[7]=held.has(index)?'Line 1':[long+'a',long+'b','blank','rare values',null][index%5];next[8]=index%40===0?'seldom':row[8]===null?null:'grade '+index%3;return next;})};
  const named=async(sheet,minRows)=>{const entered=await enter(ask,sheet),input=await prepare(ask,{...item,category:[item.category[0],{...item.category[1],settings:{minRows}}]},entered),{outcome}=await train(session,input);return outcome.status!=='completed'?short(outcome):{ids:entered.ids,features:outcome.result.features.map(feature=>feature.name),text:plain(outcome.result)};};
  for(const minRows of [1,10]){
   const one=await named(base,minRows);if(!one.features)return one;
   // The very text of a shortened name becomes a real value of its own, once in training rows and once only in held-back ones.
   const cutName=one.features.find(name=>name.includes('…')),imitation=cutName.slice(cutName.indexOf('"')+1),label=item=>JSON.stringify([item.features,item.text]).replaceAll(item.ids.line,'<line>').replaceAll(item.ids.grade,'<grade>');
   const only=rows=>({...base,rows:base.rows.map((row,index)=>held.has(index)?rows(row,index):row)}),changed=await named(only((row,index)=>[...row.slice(0,7),[imitation,'A first value',long+'0','zz'][index%4],index%2?'AAA':null,row[9]]),minRows);
   const both=await named({...base,rows:base.rows.map((row,index)=>held.has(index)||index%5!==2?row:[...row.slice(0,7),imitation,...row.slice(8)])},minRows);
   // IDs are made anew for each worksheet and are part of the hash, so the hash is left out of this comparison.
   const bare=text=>text.replace(/#[0-9a-f]{64}/g,'#');
   out.push({minRows,total:one.features.length,unique:new Set(one.features).size===one.features.length,cut:one.features.filter(name=>/…" #[0-9a-f]{64}$/.test(name)).length,blank:one.features.filter(name=>name.endsWith(': blank')).length,rare:one.features.filter(name=>name.endsWith(': rare values')).length,sameNames:!!changed.features&&bare(label(one))===bare(label(changed)),
    imitated:!!both.features&&new Set(both.features).size===both.features.length&&both.features.some(name=>name.endsWith(imitation+'"'))});
  }
  session.dispose();return out;
 },
 /** Every kind of split, both target transforms and the intervals of the final test, against plain numpy. */
 async evaluation(){
  const {session,ask}=await open(),entered={},found={},list=values=>[...values];
  for(const item of evaluation.cases){
   // Repeats need their columns as identifiers, so that question is asked about a worksheet of its own.
   const own=entered[item.rules?'repeats':'usual']??=await enter(ask,evaluation.sheet),input=await prepare(ask,item,own),plan=evaluation.plans[item.plan],same=JSON.stringify([list(input.split.holdout.train),list(input.split.holdout.test),input.split.folds.map(fold=>[list(fold.train),list(fold.check)])])===JSON.stringify([plan.train,plan.test,plan.folds.map(fold=>[fold.train,fold.check])]);
   const done=await train(session,input);if(done.outcome.status!=='completed'){found[item.name]=short(done.outcome);continue;}
   const {result}=done.outcome,known=evaluated[item.name],tested=await finalTest(session,input,done);if(tested.status!=='tested'){found[item.name]=short(tested);continue;}
   const scores=Object.fromEntries(tested.event.scores.map(score=>[score.measure,score.score.value])),{result:finished,ledger}=finishResult(result,{ledger:done.ledger,event:tested.event,context:done.job.context,finishedAt:new Date(Date.now()+1000).toISOString()});
   const begin=now(),parts={config:input.config,projection:input.projection,split:input.split,result:finished,ledger},sure=finalTestUncertainty(parts),again=finalTestUncertainty(parts),ends=MEASURES.flatMap(key=>{const {low,high}=sure.intervals.find(one=>one.measure===key);return [low,high];});
   found[item.name]={sameSplit:same,folds:difference(known.folds,result.trials[0].folds.map(fold=>fold.value)),foldPredictions:difference(known.foldPredictions,result.predictions[0].predicted),final:difference(MEASURES.map(key=>known.finalTest[key]),MEASURES.map(key=>scores[key])),finalPredictions:difference(known.finalTest.predicted,tested.event.predictions.predicted),
    warnings:result.warnings.map(warning=>warning.code),leftOut:result.rows.leftOut,interval:typeof known.intervals==='string'?(ends.every(value=>value===null)?sure.intervals[0].reason:'an interval'):difference(MEASURES.flatMap(key=>known.intervals[key]),ends),again:JSON.stringify(sure)===JSON.stringify(again),units:sure.units,unit:sure.unit,quick:now()-begin<2000};
  }
  const value={cases:found,workers};session.dispose();return value;
 },
 /** A split in time order with a gap: what the model never saw cannot change it, and rows that the split leaves out never reach Python at all. */
 async later(){
  const channel=new BroadcastChannel('regression-base-watch'),notes=[];channel.onmessage=({data})=>notes.push(data);
  const {session,ask}=await open('?watch'),out=[],plan=evaluation.plans['grouped-gap'],held=new Set(plan.test),kept=new Set([...plan.train,...plan.test]),secret=new Set();
  // Dates and heats stay, so the split is the same. Amounts end in .0625, which no other cell does. Targets below 0 have no logarithm.
  const other=pick=>({...evaluation.sheet,rows:evaluation.sheet.rows.map((row,index)=>{if(!pick(index))return row;const next=[row[0],row[1],-(1e6+index)-.0625,-(2e6+index)-.0625,index%2?'Only here':null,-(3e6+index)-.0625];for(const cell of [next[2],next[3],next[5]])secret.add(cell);return next;})});
  for(const name of ['ridge-grouped-gap','linear-later-target-log']){
   const item=evaluation.cases.find(one=>one.name===name),seen=[];
   for(const sheet of [evaluation.sheet,other(index=>!kept.has(index)),other(index=>held.has(index))]){
    notes.length=0;const entered=await enter(ask,sheet),input=await prepare(ask,item,entered),done=await train(session,input);if(done.outcome.status!=='completed')return short(done.outcome);
    await new Promise(resolve=>setTimeout(resolve,100));const before=notes.splice(0).some(([,args])=>numbersIn(args).some(value=>secret.has(value))),tested=await finalTest(session,input,done);await new Promise(resolve=>setTimeout(resolve,100));
    const after=notes.splice(0).some(([,args])=>numbersIn(args).some(value=>secret.has(value)));
    seen.push({run:Object.entries(entered.ids).reduce((text,[label,id])=>text.replaceAll(id,'<'+label+'>'),plain(done.outcome.result)),final:JSON.stringify([tested.event.scores,tested.event.predictions]),before,after});
   }
   const [usual,left,test]=seen;out.push({name,leftRun:left.run===usual.run,leftFinal:left.final===usual.final,leftSeen:left.before||left.after,heldRun:test.run===usual.run,heldFinal:test.final===usual.final,heldBefore:test.before,heldAfter:test.after});
  }
  channel.close();session.dispose();return out;
 },
 /**
  * Predictions that the worksheet cannot hold. The model learns log(strength) = width, or strength = width without a transform, from ordinary
  * rows. Then one row that it did not learn from has a far width: in a fold, and in the final test.
  */
 async boundaries(){
  const {session,ask}=await open(),{train:learned,test}=given.splits.small,out={},base=given.sheets.small,check=given.splits.small.folds[1].check[0];
  for(const [name,method,make] of [['target-log','target-log',Math.exp],['target-log1p','target-log1p',Math.expm1],['none',null,value=>value]])for(const [place,row] of [['fold',check],['final',test[0]]])for(const far of [-1000,-40,-5,0,1000]){
   // The far row has an ordinary target, so that only its prediction can be refused. Without a transform, 0 and negative predictions are right.
   const sheet={...base,rows:base.rows.map((cells,index)=>{const width=index===row?far:cells[1]/5;return [cells[0],width,cells[2],cells[3],cells[4],index===row&&method?1:make(width)];})};
   const input=await prepare(ask,{...caseOf('baseline-mean'),sheet:'small',predictors:[['width','numeric']],numeric:[step('fill','fill-number',{strategy:'median'})],category:[],model:step('model','linear'),measure:'mae',...(method?{target:step('learn',method)}:{})},await enter(ask,sheet)),done=await train(session,input),{status,message,result}=done.outcome;
   if(status!=='completed'){out[`${name} ${place} ${far}`]=message;continue;}
   const tested=await finalTest(session,input,done),{predictions}=tested.event??{},from=place==='fold'?result.predictions[0]:predictions;out[`${name} ${place} ${far}`]=tested.status==='tested'?from.predicted[from.rows.indexOf(row)]:tested.message;
  }
  const value={out,learned:learned.length,workers};session.dispose();return value;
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
  const tiny=factor=>edit(row=>{row[1]*=factor;return row;});
  await ask1('tinyRidge',tiny(1e-170),item);await ask1('tinyLinear',tiny(1e-170),caseOf('linear-all'));
  // All training rows together are fine. Without the rows that the third fold checks, the column is too close.
  await ask1('tinyInOneFold',edit((row,index)=>{if(!check.has(index))row[1]*=1e-170;return row;}),item);
  // Nothing is scaled here, or the column is constant, so there is nothing to refuse.
  await ask1('tinyBaseline',tiny(1e-170),caseOf('baseline-mean'));await ask1('tinyUnscaled',tiny(1e-170),{...item,numeric:[item.numeric[0]]});await ask1('tinyConstant',edit(row=>{row[6]=7e-170;return row;}),item);
  const change=(at,value,method)=>[edit((row,index)=>{if(index===at)row[9]=value;return row;}),{...item,target:step('learn',method)}],[first]=given.splits.steel.train;
  await ask1('logOfZero',...change(first,0,'target-log'));await ask1('log1pOfMinusOne',...change(first,-1,'target-log1p'));await ask1('log1pOfZero',...change(first,0,'target-log1p'));await ask1('logOfHeldBack',...change(given.splits.steel.test[0],-5,'target-log'));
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
