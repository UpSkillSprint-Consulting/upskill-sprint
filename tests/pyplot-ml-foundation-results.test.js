const {test}=require('node:test'),assert=require('node:assert/strict'),{readFile}=require('node:fs/promises');
const {join}=require('node:path'),root=join(__dirname,'..'),json=async path=>JSON.parse(await readFile(join(root,path),'utf8')),load=path=>import('../'+path);
const CORE='pyplot/core/',FOLDER='tests/fixtures/pyplot-reference/ml/foundation/';
let parts;
/** The worker service as the separate worker entry sets it up: with ML data and saved ML results. */
const all=()=>parts??=(async()=>{
 const modules=await Promise.all(['worker-service','result-workspace-contract','workspace-portable','ml/integration/data-service','ml/persistence/result-addition','ml/persistence/saved-experiment','ml/persistence/experiment-store','ml/persistence/row-bits','ml/contracts/ledger','ml/contracts/base'].map(name=>load(CORE+name+'.mjs')));
 const lib=Object.assign({},...modules,await load(FOLDER+'worksheet.mjs'),await load(FOLDER+'results.mjs'),{fixture:await json('tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json')});
 lib.addWorkerOperation('mlData',lib.createMLDataService);lib.addResultKind(lib.ML_RESULTS);return lib;
})();
const base=(lib,documents=[])=>({schemaVersion:1,documents,open:documents.map(item=>item.id),active:documents[0]?.id??null,layout:{...lib.LAYOUT}});
/** One open project: a real worksheet and split, a store on the page, and a worker that saves. */
async function project({storage,candidates=4,answer,seed=1,world}={}){
 const lib=await all();storage??=world?.storage??lib.memoryStorage();
 const dispatch=world?.dispatch??lib.createWorkerService({persistenceOwner:()=>'admin-a',localStorageFactory:storage.factory,portableImportsEnabled:true,cloudPersistenceEnabled:true}),ask=async(...args)=>dispatch(...args),ws=(action,args={})=>ask('workspacePersistence',{action,...args});
 const sheet=world?.sheet??await lib.enterWorksheet(ask,lib.buildWorksheet(lib.fixture).input),config=lib.configFor(lib.fixture,sheet,plain=>({...plain,split:{...plain.split,seed},search:{mode:'grid',candidates}})),rules=lib.rulesFor(sheet.id);
 const prepared={config,...await ask('mlData',{action:'prepare',config,rules,confirm:(await ask('mlData',{action:'check',config,rules})).confirm})};
 const state={saved:null},others=[],session=lib.fakeSession(answer),original=session.finalTestML;session.finalTestML=input=>original({...input,testRows:lib.testPredictions(prepared)});
 const save=async()=>{const {workspace,revision}=await ws('localSave',{id:state.saved?.id,name:'Project',expectedRevision:state.saved?.revision??null,requestId:'request-0000000001',configuration:{results:store.addTo(base(lib,others))}});state.saved={id:workspace.id,revision:revision.id};return state.saved;};
 const store=lib.createExperimentStore({session,save});
 const open=async(revision,id=state.saved.id)=>{const answer=await ws('localRestore',{id,revision,confirmed:true});state.saved={id,revision:answer.workspace.revision};return {...answer,opened:store.open(answer.configuration.results)};};
 const add=(id='ml-1',n=1,options)=>{const run=lib.madeRun(prepared,n,options);store.add({id,title:'Experiment '+n,graph:lib.GRAPH,experiment:run.experiment});return run;};
 const final=(run,confirmed='unused',id='ml-1')=>store.finalTest(id,{context:run.context,confirmed,runId:'final-'+Math.random().toString(36).slice(2),limits:{seconds:60,resultBytes:1e6}});
 return {...lib,storage,dispatch,ask,ws,sheet,prepared,state,others,session,store,save,open,add,final};
}
const events=ledger=>ledger.entries.map(entry=>entry.event);

test('projects from before ML results open, and save back to exactly the same bytes',async()=>{
 const {createWorkerService,deserializeWorkspace}=await all(),{files}=await json(FOLDER+'old-projects.json');
 for(const [name,{file,fingerprint}] of Object.entries(files)){
  const bytes=Buffer.from(file,'base64'),dispatch=createWorkerService({portableImportsEnabled:true}),ws=(action,args)=>dispatch('workspacePersistence',{action,confirmed:true,...args});
  const opened=await ws('importPortable',{blob:new Blob([bytes])}),again=await ws('capture',{configuration:opened.configuration});
  assert.equal(again.fingerprint,fingerprint,name);assert.deepEqual(Buffer.from(await again.blob.arrayBuffer()),bytes,name);
  assert.doesNotMatch(JSON.stringify((await deserializeWorkspace(again.blob)).configuration),/ledger/,name);
 }
});
test('the live PyPlot does the same with old projects, and refuses an ML project clearly without touching it',async()=>{
 const world=await project();world.add();const {blob}=await world.ws('capture',{confirmed:true,configuration:{results:world.store.addTo(base(world))}});
 // A new process has only the live code: no ML operation and no ML results.
 const {execFileSync}=require('node:child_process'),{files}=await json(FOLDER+'old-projects.json');
 const code=`import {readFileSync} from 'node:fs';import {createWorkerService} from './pyplot/core/worker-service.mjs';
  const {old,ml}=JSON.parse(readFileSync(0,'utf8')),out=[];
  for(const file of old){const bytes=Buffer.from(file,'base64'),work=createWorkerService({portableImportsEnabled:true}),ws=(action,args)=>work('workspacePersistence',{action,confirmed:true,...args});
   const opened=await ws('importPortable',{blob:new Blob([bytes])}),again=await ws('capture',{configuration:opened.configuration});out.push(Buffer.from(await again.blob.arrayBuffer()).equals(bytes));}
  const work=createWorkerService({portableImportsEnabled:true});work('register',{input:{name:'Open work',source:{kind:'sample'},columns:[{name:'x',type:'number'}],rows:[[1]]}});
  try{await work('workspacePersistence',{action:'importPortable',confirmed:true,blob:new Blob([Buffer.from(ml,'base64')])});}catch(error){out.push(error.code,error.message,work('list').datasets.map(item=>item.name).join());}
  console.log(JSON.stringify(out));`;
 const out=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',code],{cwd:root,encoding:'utf8',input:JSON.stringify({old:Object.values(files).map(item=>item.file),ml:Buffer.from(await blob.arrayBuffer()).toString('base64')})}));
 assert.deepEqual(out,[...Object.keys(files).map(()=>true),'UNSUPPORTED_WORKSPACE_VERSION','This project holds ML Studio results, which this version of PyPlot cannot open. The saved project was not changed.','Open work']);
});
test('a project without ML results keeps its version and its content, also when ML is available',async()=>{
 const {store,...lib}=await project(),plain=base(lib);assert.equal(store.addTo(plain),plain,'It is not even copied');
 const {configuration}=await lib.ws('capture',{confirmed:true,configuration:{results:plain}});assert.equal(configuration.results.schemaVersion,1);assert.equal(Object.hasOwn(configuration.results,'ledger'),false);
 for(const results of [{...plain,ledger:lib.emptyLedger()},{...plain,schemaVersion:81}])await assert.rejects(lib.ws('capture',{confirmed:true,configuration:{results}}),{code:'INVALID_RESULT_CONFIGURATION'});
});
test('an experiment with 20 combinations takes one of the 12 slots and comes back exactly as it was',async()=>{
 const world=await project({candidates:20}),{store,sheet}=world,run=world.add();
 world.others.push(...Array.from({length:11},(_,index)=>({id:'profile-'+index,title:'Profile',kind:'profile',request:{datasetId:sheet.source.datasetId,version:sheet.source.version,kind:'overview',columnIds:[]},policy:'manual',graph:{...world.GRAPH}})));
 await world.save();const before=store.documents,{configuration}=await world.open();
 assert.equal(configuration.results.schemaVersion,80);assert.equal(configuration.results.documents.length,12);assert.deepEqual(store.documents,before);assert.equal(JSON.stringify(store.documents),JSON.stringify(before),'Also in the same order, so an unchanged project saves to the same bytes');assert.equal(store.documents[0].experiment.result.trials.length,20);assert.deepEqual(store.documents[0].experiment.result,run.result);
 assert.throws(()=>store.add({id:'ml-2',title:'More',graph:world.GRAPH,experiment:run.experiment},11),/already has 12 saved results/);
 const more=world.madeRun(world.prepared,2);store.add({id:'ml-2',title:'More',graph:world.GRAPH,experiment:more.experiment});assert.throws(()=>store.addTo(base(world,world.others)),/holds up to 12/);
});
test('opening a project never trains, scores or reads a worksheet value again',async()=>{
 const world=await project(),run=world.add();assert.equal((await world.final(run)).status,'evaluated');const asked=world.session.asked.length;await world.open();assert.equal(world.session.asked.length,asked);
 // The saved-result code can reach neither the ML worker nor the code that reads worksheet values. Every import is followed.
 const {dirname,relative}=require('node:path'),seen=new Set(),follow=async file=>{if(seen.has(file))return;seen.add(file);for(const [,path] of (await readFile(file,'utf8')).matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g))await follow(join(dirname(file),path));};
 for(const name of ['row-bits','saved-experiment','result-addition'])await follow(join(root,CORE,'ml/persistence',name+'.mjs'));
 const reached=[...seen].map(file=>relative(join(root,CORE),file));assert.ok(reached.includes(join('ml','contracts','ledger.mjs')));assert.deepEqual(reached.filter(file=>/ml.(runtime|data|splits|integration)|session|worker/.test(file)),[]);
 const reader=await readFile(join(root,CORE,'ml/persistence/result-addition.mjs'),'utf8');assert.doesNotMatch(reader,/\.value\(/);
});
test('the rows are written down as used, and saved, before anything is scored',async()=>{
 const seen=[];let world;world=await project({answer:async outcome=>{
  const saved=world.storage.projects.get(world.state.saved.id).at(-1).payload,{results}=(await world.deserializeWorkspace(saved)).configuration;seen.push(events(results.ledger),results.documents[0].experiment.result.state);return outcome;}});
 const run=world.add();assert.deepEqual(await world.final(run),{status:'evaluated',saved:true,code:null,message:null});
 assert.deepEqual(seen,[['opened'],'selected']);
 const {opened}=await world.open(),[{experiment:{result}}]=world.store.documents;assert.equal(opened.interrupted,false);assert.deepEqual(events(world.store.ledger),['opened','scored']);assert.equal(result.state,'evaluated');assert.equal(result.revision,2);assert.equal(result.finalTest.reuse,'unused');
 // Once is enough: the same experiment cannot be tested again, and its result cannot be replaced.
 await assert.rejects(world.final(run),/Only a chosen model/);assert.throws(()=>world.add(),/is frozen/);assert.equal(world.session.asked.length,1);
});
test('the record outlives the result, a second experiment and a new page',async()=>{
 const world=await project(),run=world.add();await world.final(run);world.store.remove('ml-1');await world.save();
 const {configuration}=await world.open();assert.deepEqual([configuration.results.documents.length,configuration.results.schemaVersion],[0,80]);
 const again=world.add('ml-2',2);assert.equal(world.store.status('ml-2',again.context),'used');await assert.rejects(world.final(again,'unused','ml-2'),/already used its final test/);
 // Another recipe on the same held-back rows must be confirmed as such.
 const other=await project({world,candidates:5});other.store.open(configuration.results);other.state.saved=world.state.saved;const third=other.add('ml-3',3);
 assert.equal(other.store.status('ml-3',third.context),'same-rows');await assert.rejects(other.final(third,'unused','ml-3'),/may have been used before/);assert.equal((await other.final(third,'same-rows','ml-3')).status,'evaluated');
 assert.equal(other.store.documents[0].experiment.result.finalTest.reuse,'same-rows');
});
test('opening an older revision brings back its results but not its unused final test',async()=>{
 const world=await project();await world.save();const empty=world.state.saved.revision,run=world.add();await world.save();const chosen=world.state.saved.revision;await world.final(run);
 // A new worker has seen nothing, like a new visit to the page.
 const visit=async revision=>{const next=await project({storage:world.storage});const answer=await next.open(revision,world.state.saved.id);return {next,answer};};
 for(const revision of [empty,chosen]){
  const {next,answer}=await visit(revision);assert.deepEqual(events(answer.configuration.results.ledger),['opened','scored']);assert.equal(answer.configuration.results.schemaVersion,80);assert.equal(answer.finalTestRecordIncomplete,undefined);
  if(revision===chosen){assert.equal(next.store.documents[0].experiment.result.state,'selected');assert.equal(next.store.status('ml-1',run.context),'used');await assert.rejects(next.final(run),/already used its final test/);}
  await next.save();const kept=await visit();assert.deepEqual(events(kept.answer.configuration.results.ledger),['opened','scored'],'It is saved with the older results');
  world.state.saved=next.state.saved;
 }
});
test('an older file or cloud copy goes on with the longer record that this visit has seen',async()=>{
 const world=await project(),run=world.add(),before=(await world.ws('capture',{confirmed:true,configuration:{results:world.store.addTo(base(world))}})).blob;await world.final(run);
 for(const [action,args] of [['importPortable',{}],['cloudRestore',{}]]){const {configuration}=await world.ws(action,{confirmed:true,blob:before,...args});assert.deepEqual(events(configuration.results.ledger),['opened','scored'],action);assert.equal(configuration.results.documents.length,1);}
 // Another worksheet has nothing to do with it.
 const {files}=await json(FOLDER+'old-projects.json'),{configuration}=await world.ws('importPortable',{confirmed:true,blob:new Blob([Buffer.from(files['results version 1'].file,'base64')])});assert.equal(configuration.results.schemaVersion,1);
 await world.ws('new',{confirmed:true});assert.equal((await world.ws('capture',{confirmed:true,configuration:{}})).datasetCount,0);
});
test('a save that would shorten the record is refused, and the saved project stays as it was',async()=>{
 const world=await project(),run=world.add();await world.final(run);const count=world.storage.projects.get(world.state.saved.id).length,save=results=>world.ws('localSave',{id:world.state.saved.id,name:'Project',expectedRevision:world.state.saved.revision,requestId:'request-0000000002',configuration:{results}});
 // This is what today's page would save, because it does not know ML results.
 await assert.rejects(save(base(world)),{code:'FINAL_TEST_RECORD_LOST'});await assert.rejects(save(undefined),{code:'FINAL_TEST_RECORD_LOST'});await assert.rejects(world.ws('capture',{confirmed:true,configuration:{results:base(world)}}),{code:'FINAL_TEST_RECORD_LOST'});
 assert.equal(world.storage.projects.get(world.state.saved.id).length,count);assert.ok((await world.ws('capture',{confirmed:true,compatible:true,configuration:{}})).blob,'A compatible copy for older versions still works');
});
test('nothing is scored when the first save fails, and the same test can be tried again',async()=>{
 const world=await project(),run=world.add();world.storage.break(Object.assign(Error('full'),{code:'WORKSPACE_STORAGE_QUOTA'}));
 const failed=await world.final(run);assert.deepEqual([failed.status,failed.code,world.session.asked.length],['not-saved','WORKSPACE_STORAGE_QUOTA',0]);assert.deepEqual(events(world.store.ledger),['opened']);
 assert.equal((await world.final(run)).status,'evaluated');assert.deepEqual(events(world.store.ledger),['opened','scored']);
 const other=await project(),given=other.add();other.storage.break(Error('full'));await other.final(given);other.store.giveUp();assert.deepEqual(events(other.store.ledger),['opened','abandoned']);await assert.rejects(other.final(given),/already used/);
});
test('a test that is stopped, fails, lies or is cut off counts as used and gives no score',async()=>{
 const outcomes={stopped:()=>({status:'cancelled',code:null,message:'Stopped'}),failed:()=>({status:'failed',code:'OUT_OF_MEMORY',message:'No memory'}),
  'wrong entry':outcome=>({...outcome,event:{...outcome.event,ledgerEntry:'0'.repeat(64)}}),'missing row':outcome=>({...outcome,event:{...outcome.event,predictions:{...outcome.event.predictions,rows:outcome.event.predictions.rows.slice(1),actual:outcome.event.predictions.actual.slice(1),predicted:outcome.event.predictions.predicted.slice(1)}}})};
 for(const [name,answer] of Object.entries(outcomes)){
  const world=await project({answer}),run=world.add(),outcome=await world.final(run);assert.deepEqual([outcome.status,outcome.saved],['abandoned',true],name);assert.equal(world.store.documents[0].experiment.result.state,'selected',name);
  await world.open();assert.deepEqual(events(world.store.ledger),['opened','abandoned'],name);assert.equal(world.store.status('ml-1',run.context),'used',name);
 }
 // The browser closes between the first save and the score. The next visit finds an open test and closes it as used.
 let world;world=await project({answer:()=>new Promise(()=>{})});const run=world.add();void world.final(run);while(!world.session.asked.length)await new Promise(resolve=>setTimeout(resolve,5));
 const next=await project({storage:world.storage}),{opened}=await next.open(undefined,world.state.saved.id);assert.deepEqual(opened,{experiments:1,interrupted:true});assert.deepEqual(events(next.store.ledger),['opened','abandoned']);await assert.rejects(next.final(run),/already used/);
});
test('a score whose last save failed is kept on the page, and is lost as "used" if the page closes',async()=>{
 let world;world=await project({answer:outcome=>{world.storage.break(Object.assign(Error('full'),{code:'WORKSPACE_STORAGE_QUOTA'}));return outcome;}});const run=world.add(),outcome=await world.final(run);
 assert.deepEqual([outcome.status,outcome.saved,outcome.code],['evaluated',false,'WORKSPACE_STORAGE_QUOTA']);assert.equal(world.store.documents[0].experiment.result.state,'evaluated');
 const next=await project({storage:world.storage});assert.equal((await next.open(undefined,world.state.saved.id)).opened.interrupted,true);assert.equal(next.store.documents[0].experiment.result.state,'selected');assert.equal(next.store.status('ml-1',run.context),'used');
 await world.save();const last=await project({storage:world.storage});await last.open(undefined,world.state.saved.id);assert.equal(last.store.documents[0].experiment.result.state,'evaluated');
});
test('one final test at a time, no edits meanwhile, and another project takes nothing over',async()=>{
 let finish;const world=await project({answer:outcome=>new Promise(resolve=>{finish=()=>resolve(outcome);})}),run=world.add(),running=world.final(run);while(!finish)await new Promise(resolve=>setTimeout(resolve,5));
 await assert.rejects(world.final(run),/Another final test is running/);assert.throws(()=>world.store.remove('ml-1'),/Wait for the final test/);assert.throws(()=>world.add('ml-2',2),/Wait for the final test/);
 world.store.open(null);finish();assert.deepEqual(await running,{status:'abandoned',saved:false,code:'PROJECT_CHANGED',message:'Another project was opened'});assert.deepEqual([world.store.documents.length,world.store.ledger.entries.length],[0,0]);
 const gone=await project(),lost=gone.add();gone.session.holdsML=()=>false;await assert.rejects(gone.final(lost),/no longer in memory/);assert.equal(gone.store.ledger.entries.length,0,'The rows are not used up by a model that is gone');
});
test('a damaged newest revision does not lock a person out of an older one, and that is reported',async()=>{
 const world=await project(),run=world.add();await world.save();const older=world.state.saved.revision;await world.final(run);world.storage.damage(world.state.saved.id);
 const next=await project({storage:world.storage}),answer=await next.open(older,world.state.saved.id);assert.equal(answer.finalTestRecordIncomplete,true);assert.equal(next.store.documents.length,1);
});
test('a changed recipe, split, score, record or worksheet is noticed when a project opens',async()=>{
 const world=await project(),run=world.add();await world.final(run);const saved=await world.deserializeWorkspace((await world.ws('capture',{confirmed:true,configuration:{results:world.store.addTo(base(world))}})).blob);
 const changes={recipe:({experiment})=>{experiment.config.pipeline.model.settings.alpha=2;},rules:({experiment})=>{experiment.rules.duplicates=null;},'held-back rows':({experiment})=>{const {test,train}=experiment.split;experiment.split.test=train;experiment.split.train=test;},'fold rows':({experiment})=>{experiment.split.folds.reverse();},
  'used rows':({experiment})=>{const rows=world.usedRows(experiment);rows[0]=rows[0]+500-480;experiment.data.used=world.packRows([...new Set([1,...rows.slice(1)])],500);},score:({experiment})=>{experiment.result.finalTest.scores[0].score.value=.001;},
  prediction:({experiment})=>{experiment.result.predictions[1].predicted[0]+=1;},'unknown field':({experiment})=>{experiment.model='pickle';},live:document=>{document.policy='live';},source:document=>{document.request.source.version=1;},
  'dropped record':(_,results)=>{results.ledger.entries=[];},'cut record':(_,results)=>{results.ledger.entries.pop();},'edited record':(_,results)=>{results.ledger.entries[0].reuse='maybe-seen';},'missing record':(_,results)=>{delete results.ledger;},'newer record':({experiment})=>{experiment.schemaVersion=2;}};
 for(const [name,change] of Object.entries(changes)){
  const configuration=structuredClone(saved.configuration);change(configuration.results.documents[0],configuration.results);const {blob}=await world.serializeWorkspace({mode:saved.mode,datasetGraph:saved.datasetGraph,configuration,dependencies:saved.dependencies}),fresh=world.createWorkerService({portableImportsEnabled:true});
  await assert.rejects(fresh('workspacePersistence',{action:'importPortable',confirmed:true,blob}),error=>/^(ML_CONTRACT_|INVALID_)/.test(error.code)||assert.fail(name+': '+error.code+' '+error.message),name);assert.equal(fresh('list').datasets.length,0,name);
 }
});
test('stopped runs are saved too, and a finished score cannot be brought in from outside',async()=>{
 const world=await project();world.add('ml-1',1,{partial:true});await world.save();await world.open();assert.equal(world.store.documents[0].experiment.result.state,'partial');
 const other=await project(),run=other.add();await other.final(run);assert.throws(()=>world.store.add({id:'ml-2',title:'Copied',graph:world.GRAPH,experiment:other.store.documents[0].experiment}),/must be run here/);
});
test('row sets stay small up to 50,000 rows, and only one way of writing them is accepted',async()=>{
 const {packRows,unpackRows}=await all(),count=50000,begin=performance.now();let size=0;
 for(let fold=0;fold<10;fold++){const rows=Uint32Array.from(Array.from({length:count},(_,row)=>row).filter(row=>(row*7919+fold)%10===0)),rest=Uint32Array.from(Array.from({length:count},(_,row)=>row).filter(row=>(row*7919+fold)%10!==0));for(const set of [rows,rest]){const text=packRows(set,count);size+=text.length;assert.deepEqual(unpackRows(text,count),set);}}
 assert.ok(size<170000,`${size} characters for ten folds`);assert.ok(performance.now()-begin<5000);
 for(const n of [1,7,8,9,24,25])assert.deepEqual([...unpackRows(packRows([n-1],n),n)],[n-1]);
 const text=packRows([0,8],9);for(const [bad,n] of [['A'+text.slice(1,-1),9],[text.slice(0,2)+'I=',9],[text,8],[text,17],['****',9],[null,9],[text,0],[text,1.5]])assert.throws(()=>unpackRows(bad,n),{code:'ML_CONTRACT_INVALID'});
 assert.throws(()=>packRows([9],9),{code:'ML_CONTRACT_INVALID'});
});
test('the record stays in time order when a computer clock is behind',async()=>{
 const world=await project(),run=world.add(),times=['2026-12-31T12:00:00.000Z','2026-12-31T11:00:00.000Z'];const store=world.createExperimentStore({session:world.session,save:async()=>{},now:()=>times.shift()??'2020-01-01T00:00:00.000Z'});
 store.add({id:'ml-1',title:'One',graph:world.GRAPH,experiment:run.experiment});assert.equal((await store.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'final-1',limits:{seconds:60,resultBytes:1e6}})).status,'evaluated');assert.deepEqual(store.ledger.entries.map(entry=>entry.at),Array(2).fill('2026-12-31T12:00:00.000Z'));
});
test('another account in the same worker starts without the records of the first',async()=>{
 const lib=await all(),storage=lib.memoryStorage();let owner='admin-a';const dispatch=lib.createWorkerService({persistenceOwner:()=>owner,localStorageFactory:storage.factory,portableImportsEnabled:true}),world=await project({storage,world:{dispatch,storage}}),run=world.add(),before=(await world.ws('capture',{confirmed:true,configuration:{results:world.store.addTo(base(world))}})).blob;
 await world.final(run);owner='admin-b';const {configuration}=await world.ws('importPortable',{confirmed:true,blob:before});assert.deepEqual(configuration.results.ledger.entries,[]);
});
test('wrong counts, foreign predictions, another worksheet and too much data are refused on their own',async()=>{
 const world=await project(),run=world.add(),[document]=world.store.documents,{readSavedExperiment,ML_RESULTS,emptyLedger}=world,broken=change=>{const copy=structuredClone(document.experiment);change(copy);return ()=>readSavedExperiment(copy);};
 assert.throws(broken(({data})=>{data.excluded[0].count++;}),/row counts do not add up/);assert.throws(broken(({data})=>{const rows=world.usedRows({data}),extra=Array.from({length:500},(_,row)=>row).find(row=>!rows.includes(row));data.used=world.packRows([...rows,extra],500);data.excluded.find(item=>item.count>1).count--;}),/row counts do not add up/);assert.throws(broken(({data})=>{data.repeats.removed--;}),/repeated rows do not add up/);
 const held=world.prepared.split.holdout.test[0];assert.throws(broken(({result})=>{result.predictions[0].rows[0]=held;}),/a row that was not predicted/);assert.throws(broken(({result})=>{result.predictions[0].total--;const item=result.predictions[0];for(const key of ['rows','actual','predicted'])item[key].pop();}),/a row that was not predicted/);
 assert.throws(()=>ML_RESULTS.checkSources({documents:[document],ledger:emptyLedger()},{get:()=>({rowCount:501})}),/another number of rows/);
 const large=count=>Array.from({length:count},()=>({kind:'ml-experiment',experiment:{result:{state:'selected'},text:'x'.repeat(2**20)}}));ML_RESULTS.readLedger(emptyLedger(),large(11));assert.throws(()=>ML_RESULTS.readLedger(emptyLedger(),large(12)),/need 12\.0 MB, and a project holds 12 MB/);
 // The record names held-back rows that the split does not hold back. The worker compares both with the worksheet.
 const outcome=await world.store.finalTest('ml-1',{context:{...run.context,testRows:'a'.repeat(64)},confirmed:'unused',runId:'final-x',limits:{seconds:60,resultBytes:1e6}});
 assert.deepEqual([outcome.status,outcome.saved,outcome.code],['evaluated',false,'ML_CONTRACT_MISMATCH']);
});
test('the rules that were audited for the data also hold for a saved experiment',async()=>{
 const world=await project();world.add();const [{experiment}]=world.store.documents,{readSavedExperiment,sheet:{id}}=world,change=make=>{const copy=structuredClone(experiment);make(copy);return ()=>readSavedExperiment(copy);};readSavedExperiment(experiment);
 for(const [key,says] of [[id.strength,/target cannot be used to find repeated rows/],[id.use,/only by predictors, identifiers/]])assert.throws(change(({rules})=>{rules.duplicates.keys=[key];}),says);
 for(const repeats of [{sets:3,rows:99999,removed:4},{sets:4,rows:7,removed:4},{sets:0,rows:7,removed:4},{sets:200,rows:204,removed:4}])assert.throws(change(({data})=>{data.repeats=repeats;}),/counts of repeated rows do not add up/,JSON.stringify(repeats));
 // Counted only: up to as many repeats as there are rows, and never a removed one.
 const report=make=>change(copy=>{copy.rules.duplicates={...copy.rules.duplicates,mode:'report',keep:null};copy.data.excluded=copy.data.excluded.filter(item=>item.reason!=='duplicate');copy.data.excluded.find(item=>item.reason==='filtered').count+=4;copy.data.repeats={sets:3,rows:7,removed:0};make(copy);copy.provenance=world.provenanceOf(copy);});
 report(()=>{})();assert.throws(report(({data})=>{data.repeats.rows=481;}),/do not add up/);assert.throws(report(({data})=>{data.repeats.removed=4;}),/do not add up/);
 for(const reason of ['missing-time','missing-weight','invalid-weight','censored'])assert.throws(change(({data})=>{data.excluded.find(item=>item.reason==='missing-target').reason=reason;}),/reason that the recipe does not allow/,reason);
 assert.throws(change(({data})=>{data.filter=null;}),/reason that the recipe does not allow/);
});
test('a result goes with its deleted worksheet, the project can still be saved, and the record stays',async()=>{
 const world=await project(),run=world.add();await world.final(run);const other=await world.ask('register',{input:{name:'Other',source:{kind:'manual'},columns:[{name:'x',type:'number'}],rows:[[1]]}});
 assert.deepEqual(world.store.worksheets([world.sheet.source.datasetId,other.id]),[]);await world.ask('delete',{id:world.sheet.source.datasetId,version:world.sheet.source.version});
 await assert.rejects(world.save(),{code:'UNKNOWN_DATASET'},'The reason for this function');assert.deepEqual(world.store.worksheets((await world.ask('list')).datasets.map(item=>item.id)),['Experiment 1']);
 await world.save();const {configuration}=await world.open();assert.deepEqual([configuration.results.documents.length,events(configuration.results.ledger)],[0,['opened','scored']]);
});
test('an older copy that was saved as its own project goes on with the longer record of this visit',async()=>{
 const world=await project(),run=world.add();await world.save();const first=await world.final(run);assert.equal(first.status,'evaluated');world.store.remove('ml-1');
 // A copy from after the first test, and then a second test in the original.
 await world.save();const copy=(await world.ws('capture',{confirmed:true,configuration:{results:world.store.addTo(base(world))}})).blob,second=await project({world,candidates:5});second.store.open({documents:[],ledger:world.store.ledger});second.state.saved=world.state.saved;const next=second.add('ml-2',2);assert.equal((await second.final(next,'same-rows','ml-2')).status,'evaluated');
 const {workspace}=await world.ws('localCopy',{name:'Copy',requestId:'request-0000000009',blob:copy,confirmed:true}),opened=await world.ws('localRestore',{id:workspace.id,confirmed:true});assert.deepEqual(events(opened.configuration.results.ledger),['opened','scored','opened','scored']);
 // A project of its own without any record stays without one, even if it has the same worksheet.
 const plain=await world.ws('localCopy',{name:'Plain',requestId:'request-0000000010',blob:(await world.ws('capture',{confirmed:true,compatible:true,configuration:{}})).blob,confirmed:true});assert.equal((await world.ws('localRestore',{id:plain.workspace.id,confirmed:true})).configuration.results,undefined);
});

// The four findings of the audit of PR #645 at commit a53e3641. Every one goes through a real save and a real opening.
/** A project file with changed contents. Its checksums are right, so only the checks on its contents can refuse it. */
const repack=async(lib,blob,change)=>{const {mode,datasetGraph,configuration,dependencies}=await lib.deserializeWorkspace(blob);change(configuration.results);return (await lib.serializeWorkspace({mode,datasetGraph,configuration,dependencies})).blob;};
const fileOf=async world=>(await world.ws('capture',{confirmed:true,configuration:{results:world.store.addTo(base(world))}})).blob;
const refusedFile=async(world,blob,code,label)=>{const fresh=world.createWorkerService({portableImportsEnabled:true});await assert.rejects(fresh('workspacePersistence',{action:'importPortable',confirmed:true,blob}),error=>code.test(error.code+' '+error.message)||assert.fail(label+': '+error.code+' '+error.message),label);assert.equal(fresh('list').datasets.length,0,label);};
/** Moves one used training row to the row next to it that was left out. All counts and the held-back rows stay the same. */
function neighbour(world,experiment){
 const rows=[...world.usedRows(experiment)],used=new Set(rows),train=world.splitOf(experiment).holdout.train,at=[...train].find(index=>[rows[index]-1,rows[index]+1].some(row=>row>=0&&row<500&&!used.has(row))),to=[rows[at]-1,rows[at]+1].find(row=>row>=0&&row<500&&!used.has(row));
 return {from:rows[at],to,moved:rows.with(at,to).sort((a,b)=>a-b)};
}
test('ML06-P2-01: a run cannot be saved with another row mapping, rule, filter or count than it had',async()=>{
 const world=await project(),run=world.madeRun(world.prepared),{config,projection,split,report}=world.prepared,make=change=>()=>world.makeSavedExperiment({config,projection,split,rowReasons:report.rowReasons,result:run.result,...change});make({})();
 const rules=structuredClone(projection.rules);rules.duplicates.keys=[world.sheet.id.heat,world.sheet.id.line];
 for(const [name,change] of Object.entries({rules:{projection:{...projection,rules}},filter:{projection:{...projection,filter:'a'.repeat(64)}},'row labels':{projection:{...projection,rowIds:projection.rowIds.toReversed()}},'another recipe':{config:{...config,policies:{...config.policies,censored:'use-limit'}}},split:{split:{...split,folds:split.folds.toReversed()}}}))assert.throws(make(change),{code:'ML_CONTRACT_MISMATCH'},name);
 const other=report.rowReasons.slice(),first=other.findIndex(reason=>reason===1);other[first]=2;assert.throws(make({rowReasons:other}),/left-out rows are not the ones in the data/);assert.throws(make({rowReasons:report.rowReasons.slice(1)}),/left-out rows/);
 // One training row swapped with its left-out neighbour: every count is right. The worksheet knows its own rows, so the first save refuses it.
 const swapped=report.rowReasons.slice(),{from,to}=neighbour(world,run.experiment);[swapped[from],swapped[to]]=[swapped[to],swapped[from]];
 world.store.add({id:'ml-1',title:'Swapped',graph:world.GRAPH,experiment:make({rowReasons:swapped})()});await assert.rejects(world.save(),{code:'ML_CONTRACT_MISMATCH',message:/names other worksheet rows/});
 const outcome=await world.final(run);assert.deepEqual([outcome.status,world.session.asked.length],['not-saved',0],'So its final test never starts either');
});
test('ML06-P2-01: a saved project with another row mapping, key, filter or count is refused, before and after the final test',async()=>{
 for(const evaluated of [false,true]){
  const world=await project(),run=world.add();if(evaluated)assert.equal((await world.final(run)).status,'evaluated');const file=await fileOf(world),{id}=world.sheet,edit=change=>repack(world,file,results=>change(results.documents[0].experiment));
  const fresh=world.createWorkerService({portableImportsEnabled:true}),opened=await fresh('workspacePersistence',{action:'importPortable',confirmed:true,blob:await edit(()=>{})});assert.equal(opened.configuration.results.documents[0].experiment.result.state,evaluated?'evaluated':'selected');
  const changes={
   mapping:item=>{item.data.used=world.packRows(neighbour(world,item).moved,500);},'duplicate key':item=>{item.rules.duplicates.keys=[id.heat,id.carbon];},'fewer keys':item=>{item.rules.duplicates.keys=[id.sample];},'blank keys':item=>{item.rules.duplicates.blanks='match';},'kept row':item=>{item.rules.duplicates.keep='last';},
   filter:item=>{item.data.filter='b'.repeat(64);},'left-out counts':item=>{const [a,b]=item.data.excluded;a.count++;b.count--;},repeats:item=>{item.data.repeats={sets:2,rows:6,removed:4};},'row labels':item=>{item.data.rowIds='c'.repeat(64);},projection:item=>{item.result.projection='d'.repeat(64);},provenance:item=>{item.provenance='e'.repeat(64);}};
  for(const [name,change] of Object.entries(changes))await refusedFile(world,await edit(change),/ML_CONTRACT_/,`${name}, evaluated ${evaluated}`);
  // Even with a renewed provenance hash, the worksheet itself does not agree with other rows or another filter.
  for(const name of ['mapping','filter','row labels'])await refusedFile(world,await edit(item=>{changes[name](item);item.provenance=world.provenanceOf(item);}),/another filter|other worksheet rows/,name+' with a new hash');
  assert.ok(JSON.stringify(opened.configuration.results.documents[0].experiment.data).length<500,'The rows still take one bit each');
 }
});
test('ML06-P2-02: a genuine score under the opening of another model, recipe, split, worksheet or time is refused when it is saved and when it is opened',async()=>{
 const world=await project(),run=world.add();await world.final(run);const file=await fileOf(world),[{experiment:{config:{source},result}}]=world.store.documents,{openFinalTest,closeFinalTest,emptyLedger,fingerprint}=world,score=fingerprint(result),[opened]=world.store.ledger.entries;
 const own={source,config:result.config,split:result.split,testRows:run.context.testRows,modelId:result.modelId},chain=(change={},{at=opened.at,end=result.finishedAt,before=emptyLedger(),confirmed='unused'}={})=>closeFinalTest(openFinalTest(before,{...own,...change,at,confirmed}),{at:end,result:score});
 const usedBefore=closeFinalTest(openFinalTest(emptyLedger(),{...own,config:'1'.repeat(64),at:opened.at,confirmed:'unused'}),{at:opened.at,result:null}),later=new Date(Date.parse(result.finishedAt)+1000).toISOString();
 const forged={model:chain({modelId:'model-other'}),recipe:chain({config:'2'.repeat(64)}),split:chain({split:'3'.repeat(64)}),version:chain({source:{...source,version:1}}),worksheet:chain({source:{...source,datasetId:'another-sheet'}}),'held-back rows':chain({testRows:'4'.repeat(64)}),'earlier use':chain({},{before:usedBefore,confirmed:'same-rows'}),'opening time':chain({},{at:'2020-01-01T00:00:00.000Z'}),'end time':chain({},{end:later})};
 // The control: built the same way without a change, it is the genuine record.
 assert.deepEqual(chain(),world.store.ledger);
 for(const [name,ledger] of Object.entries(forged)){
  await refusedFile(world,await repack(world,file,results=>{results.ledger=ledger;}),/ML_CONTRACT_(STATE|MISMATCH)/,name);
  const results=structuredClone(world.store.addTo(base(world)));results.ledger=structuredClone(ledger);
  await assert.rejects(world.ws('capture',{confirmed:true,configuration:{results}}),error=>/^ML_CONTRACT_/.test(error.code)||assert.fail(name+' '+error.code),name+' when saving');
  // A result that was rewritten to point to the other opening does not fit either: its own hash changes with it.
  if(['model','recipe','split','version','worksheet','earlier use'].includes(name))await refusedFile(world,await repack(world,file,value=>{const {result:item}=value.documents[0].experiment,opening=ledger.entries.at(-2);item.finalTest.ledgerEntry=opening.hash;value.ledger=closeFinalTest({...ledger,entries:ledger.entries.slice(0,-1)},{at:item.finishedAt,result:fingerprint(item)});}),/names another model, recipe, split or worksheet/,name+' with a new result');
 }
});
test('ML06-P2-03: an older ML copy, opened by its own name in the same visit, knows that its experiment was tested',async()=>{
 for(const when of ['copied before the test','copied after the test']){
  const world=await project(),run=world.add();await world.save();const older=await fileOf(world),copy=()=>world.ws('localCopy',{name:'Copy',requestId:'request-0000000011',blob:older,confirmed:true});
  let made=when==='copied before the test'?await copy():null;await world.final(run);made??=await copy();const asked=world.session.asked.length,{configuration,opened}=await world.open(undefined,made.workspace.id);
  assert.deepEqual(events(configuration.results.ledger),['opened','scored'],when);assert.deepEqual(opened,{experiments:1,interrupted:false});assert.equal(world.store.documents[0].experiment.result.state,'selected');assert.equal(world.store.status('ml-1',run.context),'used',when);await assert.rejects(world.final(run),/already used its final test/);assert.equal(world.session.asked.length,asked);
  // A later visit opens the copy and has seen nothing. A copy made after the test was written with the record, and a saved one keeps it.
  if(when==='copied before the test')await world.save();const next=await project({storage:world.storage});await next.open(undefined,made.workspace.id);assert.equal(next.store.status('ml-1',run.context),'used',when+', next visit');
 }
});
test('ML06-P2-03: an ordinary project stays ordinary, and a history that cannot be joined blocks the final test',async()=>{
 const world=await project(),run=world.add(),ordinary=(await world.ws('capture',{confirmed:true,compatible:true,configuration:{results:base(world)}})).blob,empty=await fileOf(world);await world.final(run);
 const plain=await world.ws('localCopy',{name:'Plain',requestId:'request-0000000012',blob:ordinary,confirmed:true});assert.deepEqual(Buffer.from(await world.storage.projects.get(plain.workspace.id)[0].payload.arrayBuffer()),Buffer.from(await ordinary.arrayBuffer()),'Copied byte for byte');
 assert.equal((await world.ws('localRestore',{id:plain.workspace.id,confirmed:true})).configuration.results.schemaVersion,1);
 // Two visits test the same worksheet in two copies. In the first one, the other history is known but is not the same chain.
 const other=await project({storage:world.storage}),given=await other.ws('importPortable',{confirmed:true,blob:empty});other.store.open(given.configuration.results);const second=other.madeRun({...world.prepared,config:world.prepared.config},1);await other.store.finalTest('ml-1',{context:second.context,confirmed:'unused',runId:'final-other',limits:{seconds:60,resultBytes:1e6}});
 const answer=await world.ws('localRestore',{id:other.state.saved.id,confirmed:true});assert.equal(answer.finalTestRecordIncomplete,true);assert.equal(answer.configuration.results.ledgerIncomplete,true);
});
test('ML06-P2-04: with a damaged newest revision, the ones in between still tell what was used, and the gap blocks the final test for good',async()=>{
 // Revision 1 has the chosen model, revision 2 the opened test, and revision 3 the score. Revision 3 is damaged.
 const world=await project(),another=world.madeRun((await project({world,candidates:5})).prepared,2),run=world.add();await world.save();const first=world.state.saved.revision;await world.final(run);const {id}=world.state.saved;assert.equal(world.storage.projects.get(id).length,3);world.storage.damage(id);
 const visit=async revision=>{const next=await project({storage:world.storage}),answer=await next.open(revision,id);return {next,answer};},{next,answer}=await visit(first);
 assert.equal(answer.finalTestRecordIncomplete,true);assert.deepEqual(answer.opened,{experiments:1,interrupted:true,incomplete:true});assert.equal(next.store.documents[0].experiment.result.state,'selected','It can be viewed');
 assert.equal(next.store.status('ml-1',run.context),'used');await assert.rejects(next.final(run),/already used its final test/);
 next.store.add({id:'ml-2',title:'Another',graph:next.GRAPH,experiment:another.experiment});assert.equal(next.store.status('ml-2',another.context),'unknown');for(const confirmed of ['unused','same-rows','maybe-seen','unknown'])await assert.rejects(next.final(another,confirmed,'ml-2'),/record of final tests in this project is lost/);assert.equal(next.session.asked.length,0);
 // It is saved with the project, a save cannot drop it, and a later visit finds it, also from the older revision.
 await next.save();const results=structuredClone(next.store.addTo(base(next)));delete results.ledgerIncomplete;await assert.rejects(next.ws('capture',{confirmed:true,configuration:{results}}),{code:'FINAL_TEST_RECORD_LOST'});
 for(const revision of [undefined,first]){const later=await visit(revision);assert.equal(later.next.store.incomplete,true);assert.equal(later.answer.configuration.results.ledgerIncomplete,true);assert.deepEqual(events(later.next.store.ledger),['opened','abandoned']);}
});
test('ML06-P2-04: if nothing that is left knows, the status is unknown and not unused',async()=>{
 const world=await project();await world.save();const plain=world.state.saved.revision,run=world.add();await world.save();const chosen=world.state.saved.revision;await world.final(run);const {id}=world.state.saved;for(const place of [-1,-2])world.storage.damage(id,place);
 const next=await project({storage:world.storage});await next.open(chosen,id);assert.deepEqual([next.store.status('ml-1',run.context),next.store.ledger.entries.length],['unknown',0]);await assert.rejects(next.final(run),/record of final tests in this project is lost/);
 // Also from a revision that was saved before there was any ML result.
 const early=await project({storage:world.storage}),answer=await early.open(plain,id);assert.equal(answer.finalTestRecordIncomplete,true);early.store.add({id:'ml-1',title:'Again',graph:world.GRAPH,experiment:run.experiment});assert.equal(early.store.status('ml-1',run.context),'unknown');await early.save();const last=await project({storage:world.storage});await last.open(undefined,id);assert.equal(last.store.incomplete,true);
 // A project whose newest revision can be read is not touched by any of this.
 const healthy=await project(),own=healthy.add();await healthy.save();const old=healthy.state.saved.revision;healthy.others.length=0;await healthy.save();const again=await project({storage:healthy.storage}),fine=await again.open(old,healthy.state.saved.id);assert.equal(fine.finalTestRecordIncomplete,undefined);assert.equal(again.store.status('ml-1',own.context),'unused');
 for(const value of [false,null,'yes'])await assert.rejects(healthy.ws('capture',{confirmed:true,configuration:{results:{...healthy.store.addTo(base(healthy)),ledgerIncomplete:value}}}),{code:'ML_CONTRACT_INVALID'});
});
test('OPEN BLOCKER ML06-CLOUD-HISTORY: an older cloud revision in a new visit does not know about later final tests',async()=>{
 // This is not how it should be. It records the gap, so that closing it makes this test fail and the blocker is then removed on purpose.
 const world=await project(),run=world.add(),older=await fileOf(world);await world.final(run);const next=await project({storage:world.storage}),{configuration}=await next.ws('cloudRestore',{blob:older,confirmed:true});next.store.open(configuration.results);
 assert.equal(next.store.status('ml-1',run.context),'unused');assert.match(await readFile(join(root,FOLDER,'README.md'),'utf8'),/ML06-CLOUD-HISTORY/);
 // Until then the publish function of the cloud refuses every project with ML results, because it does not have the code that reads them.
 assert.doesNotMatch(await readFile(join(root,'netlify/functions/pyplot-workspace-publish.mjs'),'utf8'),/add-saved-results|addResultKind/);
});

// ML06-P2-05, from the second audit of PR #645, at commit b433fb40.
/** A project whose opening and score are both damaged, and a new visit that recovered the revision with the chosen model. No entry is left. */
async function lostRecord(){
 const world=await project();await world.save();const plain=world.state.saved.revision,run=world.add();await world.save();const chosen=world.state.saved.revision,older=await fileOf(world),ordinary=(await world.ws('capture',{confirmed:true,compatible:true,configuration:{results:base(world)}})).blob;
 const copy=async(name,blob)=>(await world.ws('localCopy',{name,requestId:'request-0000000013',blob,confirmed:true})).workspace.id,copies={ml:await copy('Older ML copy',older),ordinary:await copy('Ordinary copy',ordinary)};
 await world.final(run);const {id}=world.state.saved;for(const place of [-1,-2])world.storage.damage(id,place);
 const visit=await project({storage:world.storage}),recovered=await visit.open(chosen,id);assert.equal(recovered.finalTestRecordIncomplete,true);assert.deepEqual([visit.store.ledger.entries.length,visit.store.status('ml-1',run.context)],[0,'unknown']);
 const blocked=async label=>{assert.equal(visit.store.incomplete,true,label);assert.equal(visit.store.status('ml-1',run.context),'unknown',label);for(const confirmed of ['unused','same-rows','maybe-seen','unknown'])await assert.rejects(visit.final(run,confirmed),/record of final tests in this project is lost/,label);assert.equal(visit.session.asked.length,0,label+': nothing was scored');};await blocked('recovered');
 return {world,visit,run,id,plain,chosen,older,ordinary,copies,blocked};
}
const reopen=async({visit},action,args)=>{const answer=await visit.ws(action,{confirmed:true,...args});visit.store.open(answer.configuration.results);return answer;};
test('ML06-P2-05: a lost record without any entry still counts for an older ML copy opened by name, from a file or from the cloud',async()=>{
 const lost=await lostRecord(),{visit,copies,older,blocked,id,chosen}=lost;
 const ways={'by name':['localRestore',{id:copies.ml}],'from a file':['importPortable',{blob:older}],'from the cloud':['cloudRestore',{blob:older}],'the project again':['localRestore',{id,revision:chosen}]};
 // Every way on its own, one after another, and after an empty project in between.
 for(const between of [false,true])for(const [label,[action,args]] of Object.entries(ways)){if(between)await visit.ws('new',{confirmed:true});const answer=await reopen(lost,action,args);assert.equal(answer.finalTestRecordIncomplete,true,label);assert.deepEqual(events(answer.configuration.results.ledger),[],label);await blocked(label);}
 // Also when each of them is the first thing that follows the recovery.
 for(const [label,[action,args]] of Object.entries(ways)){const fresh=await lostRecord(),own={...args,...(args.id?{id:label==='by name'?fresh.copies.ml:fresh.id}:{}),...(args.revision?{revision:fresh.chosen}:{}),...(args.blob?{blob:fresh.older}:{})};await reopen(fresh,action,own);await fresh.blocked(label+', first');}
});
test('ML06-P2-05: neither saving nor copying clears a lost record',async()=>{
 const lost=await lostRecord(),{visit,world,older,copies,run,blocked}=lost,later=async projectId=>{const next=await project({storage:world.storage});await next.open(undefined,projectId);return next.store.status('ml-1',run.context);};
 // A save without the mark is refused for the recovered project and for its older copy.
 for(const open of [async()=>{},()=>reopen(lost,'localRestore',{id:copies.ml}),()=>reopen(lost,'importPortable',{blob:older})]){await open();const results=structuredClone(visit.store.addTo(base(visit)));assert.equal(results.ledgerIncomplete,true);delete results.ledgerIncomplete;await assert.rejects(visit.ws('capture',{confirmed:true,configuration:{results}}),{code:'FINAL_TEST_RECORD_LOST'});await assert.rejects(visit.ws('localSave',{name:'Without',expectedRevision:null,requestId:'request-0000000014',configuration:{results}}),{code:'FINAL_TEST_RECORD_LOST'});}
 // A new copy is written with the mark, so that a visit that has seen nothing finds it. So is a saved copy, and a file made now.
 const made=await visit.ws('localCopy',{name:'New copy',requestId:'request-0000000015',blob:older,confirmed:true});assert.equal(await later(made.workspace.id),'unknown');
 await reopen(lost,'localRestore',{id:copies.ml});visit.state.saved=null;await visit.save();assert.equal(await later(visit.state.saved.id),'unknown');
 const file=await fileOf(visit),fresh=await project();await reopen({visit:fresh},'importPortable',{blob:file});assert.equal(fresh.store.status('ml-1',run.context),'unknown');await blocked('after saving and copying');
});
test('ML06-P2-05: other worksheets, ordinary projects and other accounts are not touched',async()=>{
 const lost=await lostRecord(),{visit,copies,ordinary}=lost;
 // Another ML project, also with an empty record. It stays clean, its final test runs, and it is saved without the mark.
 const other=await project(),given=other.add(),answer=await visit.ws('importPortable',{confirmed:true,blob:await fileOf(other)});assert.equal(answer.finalTestRecordIncomplete,undefined);assert.equal(Object.hasOwn(answer.configuration.results,'ledgerIncomplete'),false);
 const own=await project({world:{storage:visit.storage,dispatch:visit.dispatch,sheet:other.sheet}});own.store.open(answer.configuration.results);assert.equal(own.store.status('ml-1',given.context),'unused');assert.equal((await own.final(given)).status,'evaluated');assert.equal(own.session.asked.length,1);assert.equal(Object.hasOwn(own.store.addTo(base(own)),'ledgerIncomplete'),false);
 // An ordinary project with the same worksheet keeps its version by name and from a file, and is copied byte for byte.
 for(const [action,args] of [['localRestore',{id:copies.ordinary}],['importPortable',{blob:ordinary}]]){const opened=await visit.ws(action,{confirmed:true,...args});assert.equal(opened.configuration.results.schemaVersion,1,action);assert.equal(opened.finalTestRecordIncomplete,undefined,action);assert.equal((await visit.ws('capture',{confirmed:true,configuration:opened.configuration})).configuration.results.schemaVersion,1);}
 const made=await visit.ws('localCopy',{name:'Ordinary again',requestId:'request-0000000016',blob:ordinary,confirmed:true});assert.deepEqual(Buffer.from(await visit.storage.projects.get(made.workspace.id)[0].payload.arrayBuffer()),Buffer.from(await ordinary.arrayBuffer()));
 // A whole record that is empty says nothing about a copy of its project.
 const clean=await project(),mine=clean.add(),file=await fileOf(clean);await clean.save();await clean.ws('importPortable',{confirmed:true,blob:file}).then(opened=>clean.store.open(opened.configuration.results));assert.equal(clean.store.status('ml-1',mine.context),'unused');
});
test('ML06-P2-05: what one account has lost is not known to another in the same worker',async()=>{
 const lib=await all(),lost=await lostRecord();let owner='admin-a';const dispatch=lib.createWorkerService({persistenceOwner:()=>owner,localStorageFactory:lost.world.storage.factory,portableImportsEnabled:true}),ws=(action,args)=>dispatch('workspacePersistence',{action,confirmed:true,...args});
 assert.equal((await ws('localRestore',{id:lost.id,revision:lost.chosen})).finalTestRecordIncomplete,true);assert.equal((await ws('importPortable',{blob:lost.older})).finalTestRecordIncomplete,true);
 owner='admin-b';assert.equal((await ws('importPortable',{blob:lost.older})).finalTestRecordIncomplete,undefined);
});
// ML06-P3-01 (ML06-ORDINARY-HISTORY), from the audit of PR #646, at commit 7d0c5194.
/** Opens an ordinary project in a visit that knows something, and adds ML results to it. `naive` stands for a page that never asks the worker. */
async function ordinaryToML(visit,{id,blob},{naive=false}={}){
 const answer=id?await visit.ws('localRestore',{id,confirmed:true}):await visit.ws('importPortable',{blob,confirmed:true}),asked=[],fake=visit.fakeSession(),state={id:answer.workspace?.id,revision:answer.workspace?.revision};
 assert.equal(answer.configuration.results.schemaVersion,1,'It opens as an ordinary project');assert.equal(answer.finalTestRecordIncomplete,undefined);
 const store=visit.createExperimentStore({session:{holdsML:()=>true,finalTestML:input=>{asked.push(input);return fake.finalTestML({...input,testRows:visit.testPredictions(visit.prepared)});}},...(naive?{}:{history:record=>visit.ws('finalTestRecord',record)}),
  save:async()=>{const {workspace,revision}=await visit.ws('localSave',{id:state.id,name:'Was ordinary',expectedRevision:state.revision??null,requestId:'request-0000000021',configuration:{results:store.addTo(answer.configuration.results)}});Object.assign(state,{id:workspace.id,revision:revision.id});}});
 store.open(answer.configuration.results);const run=visit.madeRun(visit.prepared,1);store.add({id:'ml-1',title:'New',graph:visit.GRAPH,experiment:run.experiment});
 return {store,run,asked,state,answer,final:confirmed=>store.finalTest('ml-1',{context:run.context,confirmed,runId:'final-9',limits:{seconds:60,resultBytes:1e6}})};
}
test('ML06-P3-01: an ordinary project that becomes an ML project after a lost record never says unused, and its final test is not scored',async()=>{
 const {visit:seen,world,copies,ordinary}=await lostRecord(),visit={...seen,prepared:world.prepared};
 for(const [label,from] of [['by name',{id:copies.ordinary}],['from a file',{blob:ordinary}]]){
  const own=await ordinaryToML(visit,from);assert.equal(own.store.status('ml-1',own.run.context),'unknown',label+', before asking');
  await own.store.consult();assert.deepEqual([own.store.incomplete,own.store.status('ml-1',own.run.context)],[true,'unknown'],label);
  for(const confirmed of ['unused','same-rows','maybe-seen','unknown'])await assert.rejects(own.final(confirmed),/record of final tests in this project is lost/,label);assert.equal(own.asked.length,0);
  assert.equal(own.store.addTo(own.answer.configuration.results).ledgerIncomplete,true,label);
 }
});
test('ML06-P3-01: the worksheet worker refuses the save before scoring, also when the page never asked or hides what it knows',async()=>{
 const {visit:seen,world,copies}=await lostRecord(),visit={...seen,prepared:world.prepared},own=await ordinaryToML(visit,{id:copies.ordinary},{naive:true}),outcome=await own.final('unused');
 assert.deepEqual([outcome.status,outcome.saved,outcome.code,own.asked.length],['not-saved',false,'FINAL_TEST_RECORD_LOST',0]);
 // The page now says that the record is incomplete, but opens a test all the same.
 const results=own.store.addTo(own.answer.configuration.results);await assert.rejects(visit.ws('capture',{confirmed:true,configuration:{results:{...results,ledgerIncomplete:true}}}),{code:'FINAL_TEST_RECORD_LOST'});
 // Without a new test the results themselves can be saved, with the mark.
 const {emptyLedger}=await all();assert.equal((await visit.ws('capture',{confirmed:true,configuration:{results:{...results,ledger:emptyLedger(),ledgerIncomplete:true}}})).configuration.results.ledgerIncomplete,true);
});
test('ML06-P3-01: rows that were used in one project count as used when its ordinary copy becomes an ML project',async()=>{
 const world=await project(),run=world.add(),blob=(await world.ws('capture',{confirmed:true,compatible:true,configuration:{results:base(world)}})).blob,copy=async()=>({id:(await world.ws('localCopy',{name:'Ordinary',requestId:'request-0000000024',blob,confirmed:true})).workspace.id}),from=[await copy(),await copy()];await world.final(run);
 // As long as no ML result is added, the ordinary project is saved as before.
 const still=await world.ws('localRestore',{id:from[0].id,confirmed:true});assert.equal((await world.ws('capture',{confirmed:true,configuration:still.configuration})).configuration.results.schemaVersion,1);
 const naive=await ordinaryToML(world,from[0],{naive:true}),refused=await naive.final('unused');assert.deepEqual([refused.status,refused.code,naive.asked.length],['not-saved','FINAL_TEST_RECORD_LOST',0]);
 const own=await ordinaryToML(world,from[1]);await assert.rejects(own.final('unused'),/already used its final test/);assert.deepEqual([own.store.status('ml-1',own.run.context),events(own.store.ledger),own.asked.length],['used',['opened','scored'],0]);
 // The record is now part of this project, also for a visit that has seen nothing.
 const {emptyLedger}=await all();const results=own.store.addTo(own.answer.configuration.results);await assert.rejects(world.ws('capture',{confirmed:true,configuration:{results:{...results,ledger:emptyLedger()}}}),{code:'FINAL_TEST_RECORD_LOST'});
 const saved=await world.ws('localSave',{name:'With record',expectedRevision:null,requestId:'request-0000000022',configuration:{results}}),fresh=await project({storage:world.storage});await fresh.open(undefined,saved.workspace.id);assert.equal(fresh.store.status('ml-1',own.run.context),'used');
});
test('ML06-P3-01: ordinary projects, other worksheets and other accounts stay as they were',async()=>{
 const lost=await lostRecord(),{copies,ordinary}=lost,visit={...lost.visit,prepared:lost.world.prepared};
 // Asking changes nothing: the ordinary project is saved as before, byte for byte.
 const own=await ordinaryToML(visit,{id:copies.ordinary});await own.store.consult();const plain=await visit.ws('capture',{confirmed:true,configuration:own.answer.configuration}),before=await visit.ws('inspectPortable',{blob:ordinary});
 assert.equal(plain.configuration.results.schemaVersion,1);assert.deepEqual(Object.keys(plain.configuration.results).sort(),['active','documents','layout','open','schemaVersion']);assert.ok(before);
 await visit.ws('localSave',{id:own.state.id,name:'Plain',expectedRevision:own.state.revision,requestId:'request-0000000023',configuration:own.answer.configuration});
 // Another worksheet in the same visit: an ordinary project becomes an ML project and may use its final test.
 const other=await project(),file=(await other.ws('capture',{confirmed:true,compatible:true,configuration:{results:base(other)}})).blob,mixed={...other,ws:visit.ws},clean=await ordinaryToML(mixed,{blob:file});await clean.store.consult();
 assert.equal(clean.store.status('ml-1',clean.run.context),'unused');assert.equal((await clean.final('unused')).status,'evaluated');assert.equal(clean.asked.length,1);
 // Another account in the same worker knows nothing of it.
 const lib=await all();let owner='admin-a';const dispatch=lib.createWorkerService({persistenceOwner:()=>owner,localStorageFactory:lost.world.storage.factory,portableImportsEnabled:true}),ws=(action,args)=>dispatch('workspacePersistence',{action,...args}),none={ledger:lib.emptyLedger(),ledgerIncomplete:false};
 await ws('localRestore',{id:lost.id,revision:lost.chosen,confirmed:true});assert.equal((await ws('finalTestRecord',none)).incomplete,true);owner='admin-b';await ws('importPortable',{blob:ordinary,confirmed:true});assert.deepEqual(await ws('finalTestRecord',none),{ledger:lib.emptyLedger(),incomplete:false});
});
test('ML06-P3-01: a worker that cannot answer leaves the status unknown, and a project that changes meanwhile is not touched',async()=>{
 const world=await project(),{prepared,GRAPH}=world,make=history=>{const store=world.createExperimentStore({session:world.session,save:async()=>{},history}),run=world.madeRun(prepared,1);store.add({id:'ml-1',title:'x',graph:GRAPH,experiment:run.experiment});return {store,run};};
 const broken=make(async()=>{throw Object.assign(Error('gone'),{code:'WORKER_LOST'});});await assert.rejects(broken.store.consult(),{code:'WORKER_LOST'});assert.equal(broken.store.status('ml-1',broken.run.context),'unknown');await assert.rejects(broken.store.finalTest('ml-1',{context:broken.run.context,confirmed:'unused',runId:'r',limits:{seconds:60,resultBytes:1e6}}),{code:'WORKER_LOST'});assert.equal(world.session.asked.length,0);broken.store.remove('ml-1');
 let answer;const slow=make(()=>new Promise(resolve=>answer=resolve)),asking=slow.store.consult();await new Promise(setImmediate);slow.store.open(undefined);answer({ledger:world.emptyLedger(),incomplete:true});await asking;assert.equal(slow.store.incomplete,false);
 // Two questions at once are one request, also while a final test starts. The worker takes only one at a time.
 let running=0,most=0,count=0;const shared=make(async record=>{count++;most=Math.max(most,++running);await new Promise(done=>setTimeout(done,5));running--;return {ledger:record.ledger,incomplete:false};});
 const both=[shared.store.consult(),shared.store.consult()];await Promise.all(both);assert.deepEqual([count,most],[1,1]);const late=shared.store.consult();await new Promise(setImmediate);shared.store.open(undefined);const next=shared.store.consult();await Promise.all([late,next]);assert.deepEqual([count,most],[3,1]);
 // An answer that forgets what the page knows is refused.
 const short=make(async()=>({ledger:world.emptyLedger(),incomplete:false}));short.store.open({ledger:world.emptyLedger(),ledgerIncomplete:true,documents:[],schemaVersion:80});await assert.rejects(short.store.consult(),/does not know the record/);assert.equal(short.store.incomplete,true);
 const wrong=make(async()=>({ledger:{...world.emptyLedger(),entries:[{}]},incomplete:false}));await assert.rejects(wrong.store.consult());assert.equal(wrong.store.status('ml-1',wrong.run.context),'unknown');
});
