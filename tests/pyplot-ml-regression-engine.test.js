// The base regression engine of ML Studio (ML08), without a browser. The numbers themselves are checked in real browsers by
// scripts/pyplot-ml-regression-engine-browser.mjs; its results are in evidence.json, and the last test here checks them again.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{readFile}=require('node:fs/promises'),{test}=require('node:test'),{join}=require('node:path');
const ROOT=join(__dirname,'..'),ENGINE='pyplot/core/ml/slices/regression-base/engine/',FIXTURE='tests/fixtures/pyplot-reference/ml/regression-base/';
const read=path=>readFile(join(ROOT,path),'utf8'),json=async path=>JSON.parse(await read(path)),load=path=>import('../'+path);
async function all(){
 const [methods,engine,capabilities,features,{FEATURES},{REGRESSION_BASE},{RUNTIME,PACKAGES},budgets,cases,sheets,browser,worker,{createMLDataService},context,{LIMITS}]=await Promise.all([load(ENGINE+'methods.mjs'),load(ENGINE+'engine.mjs'),load('pyplot/core/ml/contracts/capabilities.mjs'),load('pyplot/core/ml/integration/features.mjs'),load('pyplot/core/ml/integration/feature-list.mjs'),load(ENGINE+'feature.mjs'),load('pyplot/core/ml/runtime/asset-list.mjs'),
  load('pyplot/core/ml/runtime/budgets.mjs'),load(FIXTURE+'make_cases.mjs'),load(FIXTURE+'sheets.mjs'),load('scripts/pyplot-ml-regression-engine-browser.mjs'),load('pyplot/core/worker-service.mjs'),load('pyplot/core/ml/integration/data-service.mjs'),load('pyplot/core/ml/contracts/run-context.mjs'),load('pyplot/core/ml/contracts/limits.mjs')]);
 return {...methods,...engine,...capabilities,...features,FEATURES,REGRESSION_BASE,RUNTIME,PACKAGES,...budgets,...cases,...sheets,browser,...worker,createMLDataService,...context,LIMITS,given:await json(FIXTURE+'cases.json'),reference:await json(FIXTURE+'reference.json')};
}
const asker=({createWorkerService})=>{const service=createWorkerService();return async(...args)=>service(...args);};
/** A prepared request for one case, as the worker gets it. `change` may edit the worksheet or the case. */
async function request(lib,name,change=()=>{}){
 const item=structuredClone(lib.given.cases.find(value=>value.name===name)),sheet=structuredClone(lib.given.sheets[item.sheet]);change({item,sheet});const ask=asker(lib),entered=await lib.enter(ask,sheet);
 return {...await lib.prepare(ask,item,entered),item,sheet,ids:entered.ids,runId:'run-1',hashes:{config:'1'.repeat(64),projection:'2'.repeat(64),split:'3'.repeat(64)}};
}
/** Stands in for Python: records what it was given, and answers as told. */
function fakePython(answers={}){
 const seen={calls:[],destroyed:0},notes={same:0,wide:false,unseen:0},run={destroy(){seen.destroyed++;}};
 const own={check:()=>undefined,fold:(train,check)=>({score:[1,null],predicted:Array(check.length/4).fill(2),notes}),finish:()=>({names:[[0,null]],notes}),test:rows=>({scores:{rmse:[1,null],mae:[1,null],r2:[null,'no reason']},predicted:Array(rows.length/4).fill(2)}),...answers};
 for(const [name,answer] of Object.entries(own))run[name]=(...args)=>{seen.calls.push([name,args]);return answer(...args);};
 return {seen,python:{toPy:value=>({...value,destroy(){}}),pyimport:name=>({Run:(setup,table,target)=>{seen.module=name;seen.setup=setup;seen.table=table;seen.target=target;return run;},destroy(){}})}};
}
const pythonError=message=>Object.assign(Error(message),{name:'PythonError',type:message.split(':')[0].trim().split('\n').at(-1)});

test('the worker, the list of features and the page have one and the same record of what this engine can do',async()=>{
 const {regressionEngine,readMLCapabilities,createFeatures,REGRESSION_BASE,FEATURES,RUNTIME,EVIDENCE,modeOf}=await all(),own=readMLCapabilities(regressionEngine.manifest),features=createFeatures([REGRESSION_BASE]);
 assert.deepEqual(own.runtime,RUNTIME);assert.ok(own.methods.every(item=>item.evidence===EVIDENCE));assert.deepEqual(features.manifestFor('browser',RUNTIME),own);
 // Everything is proved in the browser and as both Python files, but for the searches of ML15. The live list is still empty, so nothing is switched on.
 assert.deepEqual(features.manifestFor('local',RUNTIME).methods.map(({evidence:_,...item})=>item),own.methods.map(({evidence:_,...item})=>item));for(const key of ['methods','measures','splits','searches'])for(const {modes,search} of REGRESSION_BASE.manifest[key])assert.equal(modeOf(modes),['random','grid'].includes(search)?'not-qualified':'browser-and-local');
 assert.equal(FEATURES.manifestFor('browser',RUNTIME),null);
});
test('the Python file is pinned, and the reference answers were made without it and without its library',async()=>{
 const {SOURCE,PACKAGES,given,reference}=await all(),source=await readFile(join(ROOT,ENGINE+SOURCE.file));assert.equal(createHash('sha256').update(source).digest('hex'),SOURCE.sha256);
 const maker=await read(FIXTURE+'make_reference.py');assert.doesNotMatch(maker,/import (?:sklearn|scipy|regression_base)|from (?:sklearn|scipy|regression_base)/);assert.equal(reference.versions.numpy,PACKAGES.numpy);assert.equal(reference.tolerance,1e-9);
 assert.deepEqual(Object.keys(reference.answers),given.cases.map(item=>item.name));
 // The scores follow from the predictions, and every kind of model, filling, scaling, grouping of rare values and limit is in the cases.
 for(const item of given.cases){
  const {train,test:held,folds}=given.splits[item.sheet],target=given.sheets[item.sheet].rows.map(row=>row.at(-1)),answer=reference.answers[item.name],guess=new Map(train.map((row,index)=>[row,answer.foldPredictions[index]]));
  const score=(rows,found)=>{const error=rows.map(row=>target[row]-found(row)),mean=rows.reduce((sum,row)=>sum+target[row],0)/rows.length,squares=error.reduce((sum,value)=>sum+value**2,0);return {rmse:Math.sqrt(squares/rows.length),mae:error.reduce((sum,value)=>sum+Math.abs(value),0)/rows.length,r2:1-squares/rows.reduce((sum,row)=>sum+(target[row]-mean)**2,0)};};
  folds.forEach(({check},index)=>assert.ok(Math.abs(score(check,row=>guess.get(row))[item.measure]-answer.folds[index])<1e-9,item.name));const final=score(held,row=>answer.finalTest.predicted[held.indexOf(row)]);for(const key of ['rmse','mae','r2'])assert.ok(Math.abs(final[key]-answer.finalTest[key])<1e-9,item.name+key);
 }
 const text=JSON.stringify(given.cases);for(const word of ['baseline','linear','ridge','median','mean','standardize','"minRows":10','use-limit'])assert.ok(text.includes(word),word);
});
test('the stored split is the one that PyPlot plans, and keeps every heat on one side',async()=>{
 const lib=await all();
 for(const [name,sheet] of Object.entries(lib.given.sheets)){
  const split=lib.given.splits[name];assert.deepEqual(await lib.plan(name,sheet),split);assert.deepEqual(lib.CASES.map(item=>item.name),lib.given.cases.map(item=>item.name));
  for(const [one,two] of [[split.train,split.test],...split.folds.map(fold=>[fold.train,fold.check])]){const heats=new Set(one.map(row=>sheet.rows[row][0]));assert.ok(two.every(row=>!heats.has(sheet.rows[row][0])));}
 }
});
test('blanks, unreadable cells, categories and detection limits reach Python as they are meant',async()=>{
 const lib=await all(),{predictorTable}=lib,edit=({item,sheet})=>{sheet.rows[0][1]='broken';sheet.rows[1][4]='<0.02';sheet.rows[2][4]='<0.02';item.invalid='treat-as-blank';};
 for(const [censored,expected] of [['use-half-limit',.01],['use-limit',.02]]){
  const input=await request(lib,'linear-all',all=>{edit(all);all.item.censored=censored;}),table=predictorTable(input),width=input.config.roles.predictors.length,at=(row,name)=>table[row*width+input.config.roles.predictors.findIndex(item=>item.columnId===input.ids[name])];
  assert.ok(Number.isNaN(at(0,'carbon')));assert.deepEqual([at(1,'copper'),at(2,'copper')],[expected,expected]);assert.equal(at(1,'carbon'),input.sheet.rows[1][1]);
  const line=input.projection.columns.find(column=>column.columnId===input.ids.line);input.sheet.rows.forEach((row,index)=>{const code=at(index,'line');if(row[7]===null)assert.ok(Number.isNaN(code));else assert.equal(line.levels[code-1],row[7]);});
 }
});
test('every column of the finished table has its own name, whatever the values are called',async()=>{
 const {featureName,LIMITS}=await all(),long='x'.repeat(LIMITS.levelCharacters),levels=new Map([['a',['blank','rare values',long,long.slice(0,-1)+'y','a "b"']],['z'.repeat(4000),['q']]]),predictors=[{columnId:'a',as:'category'},{columnId:'z'.repeat(4000),as:'category'}];
 const names=[[0,null],[0,0],[0,-1],[0,1],[0,2],[0,3],[0,4],[0,5],[1,0],[1,1],[1,null]].map(item=>featureName(item,predictors,levels));assert.equal(new Set(names.map(item=>item.name)).size,names.length);
 assert.ok(names.every(item=>item.name.length<=600&&item.from.length===1));assert.deepEqual(names.slice(0,4).map(item=>item.name),['a','a: blank','a: rare values','a = "blank"']);
});
test('a job is refused before it starts only if its table is too large, and never because the estimate is missing',async()=>{
 const lib=await all(),{regressionCost,checkCost,BUDGETS,LIMITS}=lib,predictors=(numbers,names)=>[...Array.from({length:numbers},(_,index)=>({columnId:'n'+index,as:'numeric'})),...Array.from({length:names},(_,index)=>({columnId:'c'+index,as:'category'}))];
 const job=(rows,numbers,names,levels,method='ridge')=>({config:{roles:{predictors:predictors(numbers,names)},pipeline:{model:{method}}},projection:{rowCount:rows,columns:predictors(numbers,names).map(item=>({columnId:item.columnId,...(item.as==='category'?{levels:Array(levels).fill('v')}:{})}))}});
 for(const method of ['baseline','linear','ridge'])for(const size of [[20,1,0,0],[10000,29,0,0],[10000,10,5,100],[1000,4,16,55],[2000,20,10,40]]){const input=job(...size,method),answer=checkCost(regressionCost(input),input);assert.ok(answer.cost,`${method} ${size}: ${answer.message}`);}
 assert.equal(checkCost(regressionCost(job(10000,0,10,900)),job(10000,0,10,900)).code,'ML_TOO_LARGE');
 const small=regressionCost(job(100,5,0,0)),large=regressionCost(job(10000,25,2,20));assert.ok(small.peakBytes<large.peakBytes&&small.stepSeconds<large.stepSeconds&&small.modelBytes<large.modelBytes);assert.ok(regressionCost(job(LIMITS.rows,29,0,0)).modelBytes<BUDGETS.modelBytes);
});
test('splits, searches, weights and steps without a proof are refused',async()=>{
 const lib=await all(),{regressionManifest,RUNTIME,checkCapabilities}=lib,{config}=await request(lib,'ridge-all'),manifest=lib.readMLCapabilities(regressionManifest(RUNTIME)),codes=change=>{const plain=structuredClone(config);change(plain);return checkCapabilities(plain,manifest,{rows:100,blanks:{numeric:true,category:true},encodedColumns:20}).problems.map(item=>item.code);};
 assert.deepEqual(codes(()=>{}),[]);
 for(const [change,code] of [[item=>{item.split.method='stratified';},'SPLIT_UNSUPPORTED'],[item=>{item.pipeline.model.tune={alpha:[1,2]};},'TUNING_INVALID'],[item=>{item.roles.weight='w';},'WEIGHT_UNSUPPORTED'],[item=>{item.pipeline.features=[{...item.pipeline.model,id:'extra',method:'squares'}];},'METHOD_UNKNOWN'],
  [item=>{item.pipeline.targetTransform={id:'log',method:'log',methodVersion:1,settings:{},tune:{}};},'METHOD_UNKNOWN'],[item=>{item.pipeline.numeric.shift();},'BLANKS_UNSUPPORTED'],[item=>{item.pipeline.category.pop();},'ENCODING_NEEDED'],[item=>{item.pipeline.model.settings.alpha=0;},'SETTING_INVALID'],[item=>{item.pipeline.model.settings={};},'SETTING_INVALID'],[item=>{item.measure='mape';},'MEASURE_UNSUPPORTED']])assert.ok(codes(change).includes(code),code);
});
test('the engine gives Python only training and checked rows, and keeps nothing after a failure',async()=>{
 const lib=await all(),{regressionEngine}=lib,input=await request(lib,'ridge-all'),held=new Set(input.split.holdout.test),fake=fakePython(),job=regressionEngine.openRun({request:input,runtime:fake,modelId:'model-1'});
 const stages=[];for(const step of job.steps())stages.push([step.stage,step.done,step.total,job.checkpoint()?.state??null]);
 assert.deepEqual(stages,[['preparing',0,1,null],['folds',1,4,null],['folds',2,4,null],['folds',3,4,null],['folds',4,4,'partial'],['final-fit',1,1,'partial']]);assert.equal(job.checkpoint(),job.checkpoint());
 const rows=bytes=>[...new Uint32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)];for(const [name,args] of fake.seen.calls)for(const list of args.filter(value=>value instanceof Uint8Array))assert.ok(rows(list).length&&rows(list).every(row=>!held.has(row)),name);
 const result=job.finish();assert.deepEqual([result.state,result.modelId,result.selected,result.trialsPlanned],['selected','model-1','trial-1',1]);assert.deepEqual(result.predictions[0].rows,[...input.split.holdout.train]);
 // Only the final test hands over the held-back rows, all of them.
 const test=regressionEngine.openFinalTest({request:{modelId:'model-1',ledgerEntry:'4'.repeat(64)},model:job.model});for(const step of test.steps())assert.equal(step.stage,'finishing');assert.deepEqual(rows(fake.seen.calls.at(-1)[1][0]),[...held]);assert.deepEqual(test.finish().scores.map(item=>item.measure),['rmse','mae','r2']);assert.deepEqual(test.finish().scores[2].score,{value:null,reason:'no reason'});
 assert.equal(fake.seen.destroyed,0);job.close();job.close();assert.equal(fake.seen.destroyed,1);
});
test('a message of a library never reaches the person, because it could quote a value',async()=>{
 const lib=await all(),{regressionEngine}=lib,input=await request(lib,'ridge-all'),fail=error=>{const job=regressionEngine.openRun({request:input,runtime:fakePython({fold(){throw error;}}),modelId:'model-1'});try{for(const _ of job.steps());}catch(found){return found;}return null;};
 const hidden=fail(pythonError('Traceback\nValueError: could not use 1234.5 in row 7'));assert.deepEqual([hidden.code,hidden.message],['FIT_FAILED','The model could not be trained on this data']);
 assert.deepEqual([fail(pythonError('Traceback\nregression_base.NotTrained: A score is not a number')).code,fail(pythonError('Traceback\nregression_base.TooLarge: The table is large')).code],['FIT_FAILED','UNSUPPORTED']);
 // Memory trouble has its own answer in the worker, so it goes through as it is.
 for(const error of [pythonError('Traceback\nMemoryError: no'),new RangeError('The memory limit for ML jobs was reached')])assert.equal(fail(error),error);
});
test('R² is refused before any training when one fold has only equal values',async()=>{
 const lib=await all(),fold=new Set(lib.given.splits.steel.folds[1].check),change=measure=>({item,sheet})=>{item.measure=measure;sheet.rows.forEach((row,index)=>{if(fold.has(index))row[row.length-1]=500;});};
 const go=async measure=>{const fake=fakePython(),job=lib.regressionEngine.openRun({request:await request(lib,'ridge-all',change(measure)),runtime:fake,modelId:'model-1'});try{for(const _ of job.steps());}catch(error){return [error.code,error.message,fake.seen.calls.length];}return 'trained';};
 const [code,message,calls]=await go('r2');assert.deepEqual([code,calls],['UNSUPPORTED',0]);assert.match(message,/fold 2.*Choose another measure, or fewer folds/);assert.equal(await go('rmse'),'trained');
});
test('notes become short messages with counts and without names or values',async()=>{
 const {warningsFrom}=await all(),quiet={same:0,wide:false,unseen:0};assert.deepEqual(warningsFrom([quiet,quiet],quiet),[]);
 const list=warningsFrom([{same:1,wide:true,unseen:3},{same:0,wide:true,unseen:1}],{same:2,wide:false,unseen:0});assert.deepEqual(list.map(item=>item.code),['unseen-category','constant-column','more-columns-than-rows']);
 assert.match(list[0].message,/^4 checked rows had/);assert.match(list[1].message,/^Up to 2 number columns .* in 1 of 2 folds/);assert.match(list[2].message,/in 2 of 2 folds/);assert.match(warningsFrom([quiet],{...quiet,same:1})[0].message,/^Up to 1 number column had .* in the final training/);
});
test('the browser evidence is complete, was made with these files, and still passes when checked again',async()=>{
 const {browser:{CHECKS,codeHash}}=await all(),{ASSETS_HASH}=await load('pyplot/core/ml/runtime/asset-list.mjs'),evidence=await json(FIXTURE+'evidence.json');
 assert.deepEqual(evidence.results.map(item=>item.engine),['chromium','webkit']);assert.equal(evidence.assets,ASSETS_HASH);
 assert.equal(evidence.code,await codeHash(),'The code has changed since. Run scripts/pyplot-ml-regression-engine-browser.mjs --out '+FIXTURE+'evidence.json');
 for(const {failures,checks} of evidence.results){assert.deepEqual(failures,[]);assert.deepEqual(Object.keys(checks),Object.keys(CHECKS));for(const [name,verify] of Object.entries(CHECKS))verify(checks[name]);}
});
