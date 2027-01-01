// The test page of ML06: a real session, the worksheet worker with ML data added, a real worksheet, and the ML04 test model.
import {DatasetWorkerClient} from '/pyplot/core/worker-client.mjs';
import {WorkspaceSession} from '/pyplot/core/session.mjs';
import {readMLCapabilities} from '/pyplot/core/ml/contracts/capabilities.mjs';
import {emptyLedger,openFinalTest} from '/pyplot/core/ml/contracts/ledger.mjs';
import {splitFingerprint} from '/pyplot/core/ml/contracts/split-plan.mjs';
import {BUDGETS} from '/pyplot/core/ml/runtime/budgets.mjs';
import {RUNTIME} from '/pyplot/core/ml/runtime/asset-list.mjs';
import {MLJobLane} from '/pyplot/core/ml/runtime/job-lane.mjs';
import {createExperimentStore} from '/pyplot/core/ml/persistence/experiment-store.mjs';
import {makeSavedExperiment} from '/pyplot/core/ml/persistence/saved-experiment.mjs';
import {addResultView,createResultWorkspaceView} from '/pyplot/core/result-workspace-view.mjs';
import {listThemes} from '/pyplot/core/theme-catalog.mjs';
import {createFeatures} from '/pyplot/core/ml/integration/features.mjs';
import {createMLResultView} from '/pyplot/core/ml/integration/result-view.mjs';
import {PROBE} from './probe-feature.mjs';
import {probeManifest,ridgeCost} from '../runtime/ridge-manifest.mjs';
import {buildWorksheet,configFor,enterWorksheet,rulesFor,storedSplit} from './worksheet.mjs';

const get=async path=>(await fetch(path)).json(),HERE='/tests/fixtures/pyplot-reference/ml/',fixture=await get(HERE+'runtime/ridge-probe.json'),planned=await get(HERE+'foundation/planned-split.json');
const manifest=readMLCapabilities(probeManifest(RUNTIME)),limits={seconds:120,resultBytes:2e6};
/** `entry` chooses the worksheet worker: the separate one with ML data, or the live one. */
async function open(entry='/pyplot/core/ml/integration/worksheet-entry.mjs'){
 const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),
  workerFactory:options=>new DatasetWorkerClient({...options,...(entry?{workerFactory:()=>new Worker(entry,{type:'module'})}:{})}),
  // The test model runs in WebKit here, as in the ML04 checks. The product still refuses ML jobs in WebKit.
  mlFactory:({gate})=>new MLJobLane({manifest,gate,cost:ridgeCost,allowWebKit:true,budgets:BUDGETS,createWorker:()=>new Worker('/pyplot/core/ml/runtime/probe.worker.mjs',{type:'module'})})});
 await session.update({id:'admin-a'});return {session,ask:(operation,args,options)=>session.request(operation,args,options)};
}
const difference=(expected,actual)=>{if(expected.length!==actual.length)throw Error('Different lengths');return Math.max(...expected.map((value,index)=>Math.abs(value-actual[index])/Math.max(1,Math.abs(value))));};
/** Trains and scores once, and compares every number with ordinary Python. */
async function compare(session,name,{config,projection,split},known){
 const job=session.runML({runId:name,config,projection,split,limits}),outcome=await job.done;if(outcome.status!=='completed')return {status:outcome.status,code:outcome.code,message:outcome.message};
 const {result}=outcome,ledger=openFinalTest(emptyLedger(),{at:new Date().toISOString(),source:config.source,config:job.context.hashes.config,split:splitFingerprint(split),testRows:job.context.testRows,modelId:result.modelId,confirmed:'unused'});
 const tested=await session.finalTestML({runId:name+'-final',result,context:job.context,ledger,limits}).done;if(tested.status!=='tested')return {status:tested.status,code:tested.code,message:tested.message};
 const scores=Object.fromEntries(tested.event.scores.map(item=>[item.measure,item.score.value]));
 return {status:'completed',chosen:Math.abs(result.trials.find(item=>item.id===result.selected).settings.model.alpha-known.best)<1e-9,
  foldScores:difference(known.trials.flatMap(item=>item.folds),result.trials.flatMap(item=>item.folds.map(fold=>fold.value))),foldPredictions:difference(known.foldPredictions,result.predictions[0].predicted),
  finalScores:difference(['rmse','mae','r2'].map(key=>known.finalTest[key]),['rmse','mae','r2'].map(key=>scores[key])),finalPredictions:difference(known.finalTest.predicted,tested.event.predictions.predicted)};
}
const code=promise=>promise.then(()=>null,error=>error.code);
const scenarios={
 /** Worksheet, rules, split, training and final test. The answers were made without any of this code. */
 async answers(){
  const {session,ask}=await open(),sheet=await enterWorksheet(ask,buildWorksheet(fixture).input),config=configFor(fixture,sheet),rules=rulesFor(sheet.id);
  const seen=await ask('mlData',{action:'check',config,rules}),unconfirmed=await code(ask('mlData',{action:'prepare',config,rules})),made=await ask('mlData',{action:'prepare',config,rules,confirm:seen.confirm});
  const stored=await compare(session,'stored-split',{config,projection:made.projection,split:storedSplit(fixture,made.projection)},fixture),own=await compare(session,'planned-split',{config,projection:made.projection,split:made.split},planned);
  const {rowIds}=made.projection,after=await ask('metadata',sheet.source);session.dispose();
  return {usable:seen.usable,excluded:Object.fromEntries(seen.excluded.map(item=>[item.reason,item.count])),unconfirmed,rows:made.report.rows,uniqueRows:new Set(rowIds).size,stored,own,versionAfter:after.version,versionBefore:sheet.source.version};
 },
 async profile(){
  const {session,ask}=await open(),sheet=await enterWorksheet(ask,buildWorksheet(fixture).input),config=configFor(fixture,sheet),made=await ask('mlData',{action:'prepare',config}),held=new Set(Array.from(made.split.holdout.test,row=>made.projection.rowIds[row]));
  const request={providerSchemaVersion:1,selection:{schemaVersion:1,analysisSchemaVersion:1,analysisId:'histogram',datasetPin:sheet.source,roles:{measurement:[sheet.id.strength]}}},opened=await ask('mlData',{action:'profile',handle:made.handle,request});
  let read=0,leaked=0;for(let offset=0;offset!==null;){const page=await ask('analysisData',{action:'page',handle:opened.handle,offset,limit:80});read+=page.rows.length;leaked+=page.rows.filter(row=>held.has(row.rowId)).length;offset=page.nextOffset;}
  const widened=await code(ask('mlData',{action:'profile',handle:made.handle,request:{...request,rowSelection:{mode:'all'}}}));
  // Another split of the same worksheet: the profile of the first one must be gone, or it would show rows that are now held back.
  const next=await ask('mlData',{action:'prepare',config:{...config,split:{...config.split,seed:config.split.seed+1}}}),earlier=new Set(Array.from(made.split.holdout.train,row=>made.projection.rowIds[row]));
  const wouldLeak=Array.from(next.split.holdout.test,row=>next.projection.rowIds[row]).filter(row=>earlier.has(row)).length,old=await code(ask('analysisData',{action:'page',handle:opened.handle,offset:0,limit:80})),left=(await ask('analysisData',{action:'resources'})).handles;
  session.dispose();return {read,training:made.split.holdout.train.length,leaked,widened,wouldLeak:wouldLeak>0,old,left};
 },
 /** A real model, a real final test and real browser storage. Then new sessions open the newest and an older revision. */
 async saved(){
  const graph={title:'Strength',horizontalLabel:'Actual',verticalLabel:'Predicted',grid:true,legend:false,presetId:'ocean-analytics',overrides:{}},layout={navigator:20,results:60,navigatorCollapsed:false,worksheetCollapsed:false};
  const {session,ask}=await open(),ws=(send,action,args={})=>send('workspacePersistence',{action,...args});await ws(ask,'localEnable',{consent:true});
  const sheet=await enterWorksheet(ask,buildWorksheet(fixture).input),config=configFor(fixture,sheet),rules=rulesFor(sheet.id),{confirm}=await ask('mlData',{action:'check',config,rules}),made=await ask('mlData',{action:'prepare',config,rules,confirm});
  let project=null,saves=0;const revisions=[];
  const store=createExperimentStore({session,save:async()=>{
   const answer=await ws(ask,'localSave',{...(project?{id:project.id}:{}),name:'ML project',expectedRevision:project?.revision??null,requestId:crypto.randomUUID(),configuration:{results:store.addTo({schemaVersion:1,documents:[],open:[],active:null,layout})}});
   project={id:answer.workspace.id,revision:answer.revision.id};revisions.push(answer.revision.id);saves++;}});
  const job=session.runML({runId:'saved-run',config,projection:made.projection,split:made.split,limits}),outcome=await job.done;if(outcome.status!=='completed')return {status:outcome.status,message:outcome.message};
  store.add({id:'ml-1',title:'Ridge',graph,experiment:makeSavedExperiment({config,projection:made.projection,split:made.split,rowReasons:made.report.rowReasons,result:outcome.result})});
  const tested=await store.finalTest('ml-1',{context:job.context,confirmed:store.status('ml-1',job.context),runId:'saved-final',limits}),before=JSON.stringify(store.documents);session.dispose();
  // A new session has a new worker, no model and no memory of the test.
  const visit=async revision=>{
   const next=await open(),answer=await ws(next.ask,'localRestore',{id:project.id,...(revision?{revision}:{}),confirmed:true}),own=createExperimentStore({session:next.session,save:async()=>{}}),opened=own.open(answer.configuration.results),status=own.status('ml-1',job.context),trained=next.session.holdsML(outcome.result.modelId);
   const [document]=own.documents,known=document.experiment.result.finalTest;next.session.dispose();
   return {opened,status,trained,same:JSON.stringify(own.documents)===before,state:document.experiment.result.state,events:own.ledger.entries.map(entry=>entry.event),
    scores:known&&difference(['rmse','mae','r2'].map(key=>planned.finalTest[key]),['rmse','mae','r2'].map(key=>known.scores.find(item=>item.measure===key).score.value))};
  };
  const newest=await visit(),older=await visit(revisions[0]);
  // The live worker, as PyPlot runs it today.
  const live=await open(null),refused=await code(ws(live.ask,'localRestore',{id:project.id,confirmed:true})),listed=(await ws(live.ask,'localList')).length;live.session.dispose();
  // The newest revision is damaged in the browser's own database. The one before it holds the opened test.
  const database=await new Promise((resolve,reject)=>{const ask=indexedDB.open('upskillsprint-pyplot-workspaces');ask.onsuccess=()=>resolve(ask.result);ask.onerror=()=>reject(ask.error);});
  const spoiled=await new Promise((resolve,reject)=>{let count=0;const work=database.transaction('chunks','readwrite'),cursor=work.objectStore('chunks').openCursor();
   cursor.onsuccess=()=>{const at=cursor.result;if(!at)return;if(at.value.revisionId===project.revision){const {data}=at.value,size=data.size??data.byteLength,zeros=new Uint8Array(size);at.update({...at.value,data:data instanceof Blob?new Blob([zeros],{type:data.type}):zeros.buffer});count++;}at.continue();};work.oncomplete=()=>resolve(count);work.onerror=()=>reject(work.error);});database.close();
  const damaged=await open(),newestCode=await code(ws(damaged.ask,'localRestore',{id:project.id,confirmed:true})),rescued=await ws(damaged.ask,'localRestore',{id:project.id,revision:revisions[0],confirmed:true}),guarded=createExperimentStore({session:{...damaged.session,holdsML:()=>true},save:async()=>{}}),reopened=guarded.open(rescued.configuration.results);
  const damage={spoiled:spoiled>0,newestCode,flag:rescued.finalTestRecordIncomplete,reopened,status:guarded.status('ml-1',job.context),refused:await code(guarded.finalTest('ml-1',{context:job.context,confirmed:'unused',runId:'again',limits}))};await ws(damaged.ask,'localRemove',{id:project.id,expectedRevision:project.revision,confirmed:true});damaged.session.dispose();
  return {tested:tested.status,saved:tested.saved,saves,newest,older,damage,live:{refused,listed}};
 },
 /**
  * ML06-P3-01: a project is copied without its ML results, and then its final test is run with the real model. The ordinary copy becomes an ML
  * project in the same visit, with the same trained model still in memory. Nothing may be scored a second time.
  */
 async ordinary(){
  const {session,ask}=await open(),ws=(action,args={})=>ask('workspacePersistence',{action,...args}),graph={title:'',horizontalLabel:'',verticalLabel:'',grid:true,legend:false,presetId:'ocean-analytics',overrides:{}},plain={schemaVersion:1,documents:[],open:[],active:null,layout:{navigator:20,results:60,navigatorCollapsed:false,worksheetCollapsed:false}};
  await ws('localEnable',{consent:true});const sheet=await enterWorksheet(ask,buildWorksheet(fixture).input),config=configFor(fixture,sheet),rules=rulesFor(sheet.id),{confirm}=await ask('mlData',{action:'check',config,rules}),made=await ask('mlData',{action:'prepare',config,rules,confirm});
  const saver=(place,results)=>async()=>{const answer=await ws('localSave',{...(place.id?{id:place.id}:{}),name:place.name,expectedRevision:place.revision??null,requestId:crypto.randomUUID(),configuration:{results:results()}});place.id=answer.workspace.id;place.revision=answer.revision.id;};
  const places=['Ordinary A','Ordinary B','ML'].map(name=>({name}));for(const place of places.slice(0,2))await saver(place,()=>plain)();
  const job=session.runML({runId:'ordinary-run',config,projection:made.projection,split:made.split,limits}),outcome=await job.done;if(outcome.status!=='completed')return {status:outcome.status,message:outcome.message};
  let scored=0;const counted={holdsML:id=>session.holdsML(id),finalTestML:input=>{scored++;return session.finalTestML(input);}},experiment=makeSavedExperiment({config,projection:made.projection,split:made.split,rowReasons:made.report.rowReasons,result:outcome.result});
  const start=(place,history,results=plain)=>{const store=createExperimentStore({session:counted,history,save:saver(place,()=>store.addTo(results))});store.open(results);store.add({id:'ml-1',title:'Ridge',graph,experiment});return store;},test=(store,confirmed)=>store.finalTest('ml-1',{context:job.context,confirmed,runId:'final-'+crypto.randomUUID().slice(0,8),limits}),history=record=>ws('finalTestRecord',record);
  const first=(await test(start(places[2],history),'unused')).status,after=scored,opened=async place=>{const answer=await ws('localRestore',{id:place.id,confirmed:true});place.revision=answer.workspace.revision;return answer.configuration.results;};
  // A page that never asks: the worker refuses the save, so the model is not reached.
  const blind=await test(start(places[0],null,await opened(places[0])),'unused'),version=(await opened(places[1])).schemaVersion,asking=start(places[1],history,plain),before=asking.status('ml-1',job.context);await asking.consult();
  const value={first,after,held:session.holdsML(outcome.result.modelId),blind:[blind.status,blind.code],version,before,status:asking.status('ml-1',job.context),again:await code(test(asking,'unused')),scored};
  for(const {id} of places){const {workspace}=await ws('localRestore',{id,confirmed:true});await ws('localRemove',{id,expectedRevision:workspace.revision,confirmed:true});}session.dispose();return value;
 },
 /**
  * The ML04 model through everything that a person will use: worksheet, split, the capabilities from the feature list, training, PyPlot's results
  * area, the final test, saving, and a new session that shows it all again without a model. What is drawn is compared with ordinary Python.
  */
 async shown(){
  const features=createFeatures([PROBE]);let controls;addResultView(createMLResultView({features,onReady(made){controls=made;}}));
  const same=JSON.stringify(features.manifestFor('browser',RUNTIME))===JSON.stringify({...manifest,measures:manifest.measures}),workers=[],Own=globalThis.Worker;globalThis.Worker=function(url,options){workers.push(String(url));return new Own(url,options);};
  const layout={navigator:20,results:60,navigatorCollapsed:false,worksheetCollapsed:false},wait=async(what,test)=>{for(let left=400;left;left--){if(test())return;await new Promise(done=>setTimeout(done,25));}throw Error('Waited too long: '+what);};
  /** One visit: a session and a results area on a clean page. */
  const visit=async()=>{
   const root=document.createElement('main'),{session,ask}=await open();document.body.replaceChildren(root);let view;const refuse=()=>{throw Error('Nothing may be calculated for a saved result');};
   view=createResultWorkspaceView({document,root,navigator:document.createElement('aside'),reveal(){view.visible(true);},changed(){},editProfile(){},renderProfile(){},getOwner:()=>null,api:{statisticalProfile:refuse,statisticalComputation:refuse,metadata:refuse}});view.show(true);view.visible(true);
   const plot=id=>root.querySelector(`[data-chart="${id}"] [role=img]`),drawn=()=>wait('charts',()=>[...root.querySelectorAll('[data-chart]')].every(card=>card.querySelector('.main-svg')));
   return {root,session,ask,view,controls,plot,drawn,ws:(action,args={})=>ask('workspacePersistence',{action,...args}),cards:()=>[...root.querySelectorAll('[data-chart]')].map(card=>card.dataset.chart)};
  };
  const first=await visit(),{ask,ws,view}=first;await ws('localEnable',{consent:true});
  const sheet=await enterWorksheet(ask,buildWorksheet(fixture).input),config=configFor(fixture,sheet),rules=rulesFor(sheet.id),{confirm}=await ask('mlData',{action:'check',config,rules}),made=await ask('mlData',{action:'prepare',config,rules,confirm});view.datasets({datasets:[{id:sheet.source.datasetId,version:sheet.source.version,name:'Strength tests'}]});
  let project=null;first.controls.connect({session:first.session,history:record=>ws('finalTestRecord',record),save:async()=>{const answer=await ws('localSave',{...(project?{id:project.id}:{}),name:'Shown',expectedRevision:project?.revision??null,requestId:crypto.randomUUID(),configuration:{results:view.capture(layout)}});project={id:answer.workspace.id,revision:answer.revision.id};}});
  const mode=features.recipeMode(config,{rows:made.projection.rowCount,blanks:{numeric:true,category:true},encodedColumns:null},{runtime:RUNTIME}).mode;
  const job=first.session.runML({runId:'shown-run',config,projection:made.projection,split:made.split,limits}),outcome=await job.done;if(outcome.status!=='completed')return {status:outcome.status,message:outcome.message};
  first.controls.record({id:'ml-1',title:'Ridge',graph:{title:'',horizontalLabel:'',verticalLabel:'',grid:true,legend:false,presetId:'ocean-analytics',overrides:{}},experiment:makeSavedExperiment({config,projection:made.projection,split:made.split,rowReasons:made.report.rowReasons,result:outcome.result})});await first.drawn();
  const heldValues=new Set(Array.from(made.split.holdout.test,row=>made.projection.rowIds[row])),before={cards:first.cards(),text:first.root.textContent.includes('The final test has not been run'),points:first.plot('probe-agreement').data[0].x.length,named:[...heldValues].some(id=>first.root.textContent.includes(id))};
  // The status is "unknown" until the worksheet worker has answered.
  await first.controls.store.consult();
  const tested=await first.controls.finalTest('ml-1',{context:job.context,confirmed:first.controls.store.status('ml-1',job.context),runId:'shown-final',limits});await first.drawn();
  const known=JSON.stringify(first.controls.store.documents[0].experiment),drawnNumbers=()=>({folds:difference(planned.foldPredictions,[...first.plot('probe-agreement').data[0].y]),final:difference(planned.finalTest.predicted,[...first.plot('probe-final-agreement').data[0].y])}),numbers=drawnNumbers();
  // Every theme on every chart: the background is the theme's, and the drawn numbers stay.
  const wrong=[],press=text=>[...first.root.querySelectorAll('button')].find(item=>item.textContent===text).click();
  for(const theme of listThemes()){
   const choice=[...first.root.querySelectorAll('select')].find(item=>item.getAttribute('aria-label')==='Theme');choice.value=theme.id;choice.dispatchEvent(new Event('change'));press('Apply graph options');
   try{await wait(theme.id,()=>first.cards().every(id=>first.plot(id)._fullLayout.paper_bgcolor.toLowerCase()===theme.colors.paper.toLowerCase()));}catch{wrong.push(theme.id);}
   if(JSON.stringify(drawnNumbers())!==JSON.stringify(numbers))wrong.push(theme.id+' numbers');
  }
  const kept=JSON.stringify(first.controls.store.documents[0].experiment)===known;await ws('localSave',{id:project.id,name:'Shown',expectedRevision:project.revision,requestId:crypto.randomUUID(),configuration:{results:view.capture(layout)}});const cards=first.cards(),last=listThemes().at(-1);first.session.dispose();
  // A new visit. No model is there, and none may be started.
  const started=workers.length,next=await visit(),answer=await next.ws('localRestore',{id:project.id,confirmed:true});next.view.restore(answer.configuration.results);next.view.datasets({datasets:answer.datasets});await next.drawn();
  const again={cards:JSON.stringify(next.cards())===JSON.stringify(cards),same:JSON.stringify(next.controls.store.documents[0].experiment)===known,theme:next.plot('probe-agreement')._fullLayout.paper_bgcolor.toLowerCase()===last.colors.paper.toLowerCase(),
   final:difference(planned.finalTest.predicted,[...next.plot('probe-final-agreement').data[0].y]),used:next.root.textContent.includes('Final test done once'),mlWorkers:workers.slice(started).filter(url=>/\/ml\/runtime\//.test(url)).length};
  await next.ws('localRemove',{id:project.id,expectedRevision:answer.workspace.revision,confirmed:true});next.session.dispose();globalThis.Worker=Own;
  return {same,mode,tested:tested.status,trained:workers.filter(url=>/\/ml\/runtime\//.test(url)).length>0,before,cards,numbers,themes:listThemes().length,wrong,kept,again};
 },
 /** The largest job, how long the page is held up, and a stop in the middle. */
 async large(){
  const {session,ask}=await open(),names=Array.from({length:28},(_,index)=>'x'+index),rows=Array.from({length:10000},(_,row)=>['H'+Math.floor(row/10),row%97,...names.map((_,index)=>((row*(index*7+3))%1009)/1009)]);
  const sheet=await ask('register',{input:{name:'Large',source:{kind:'manual'},columns:[{name:'heat',type:'text'},{name:'y',type:'number'},...names.map(name=>({name,type:'number'}))],rows}}),[heat,y,...x]=sheet.columns.map(column=>column.id);
  const config=configFor(fixture,{source:{datasetId:sheet.id,version:1},id:{heat,strength:y}},plain=>({...plain,roles:{...plain.roles,predictors:x.map(columnId=>({columnId,as:'numeric'}))},pipeline:{...plain.pipeline,category:[]}}));
  let last=performance.now(),longest=0;const timer=setInterval(()=>{const now=performance.now();longest=Math.max(longest,now-last-10);last=now;},10),begin=performance.now(),made=await ask('mlData',{action:'prepare',config}),ms=Math.round(performance.now()-begin);clearInterval(timer);
  const stop=new AbortController(),start=performance.now(),run=code(ask('mlData',{action:'prepare',config},{signal:stop.signal}));setTimeout(()=>stop.abort(),30);const stopped=await run,stoppedMs=Math.round(performance.now()-start);
  const next=(await ask('list')).datasets.length;session.dispose();return {rows:made.projection.rowCount,test:made.split.holdout.test.length,ms,longestPageStallMs:Math.round(longest),stopped,stoppedMs,next};
 },
 /** The worksheet worker that PyPlot really uses does not have the operation. */
 async live(){const {session,ask}=await open(null),answer=await code(ask('mlData',{action:'check'})),datasets=(await ask('list')).datasets.length;session.dispose();return {answer,datasets};}
};
const tasks=[];
globalThis.spike={begin(name,args){const task={result:null};scenarios[name](args).then(value=>{task.result={value};},error=>{task.result={code:error.code??error.name,message:String(error.message)};});return tasks.push(task)-1;},poll:id=>JSON.stringify(tasks[id].result)};
document.title='ready';
