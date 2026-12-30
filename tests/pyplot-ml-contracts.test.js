import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import test from 'node:test';
import {canonical,checkBytes,contract,dictionary,fingerprint,flag,listBytes,storedBytes,textBytes} from '../pyplot/core/ml/contracts/base.mjs';
import {checkCapabilities,DEFERRED,readMLCapabilities} from '../pyplot/core/ml/contracts/capabilities.mjs';
import {configHash,readMLConfig,readMLLayout,SPLIT_METHODS} from '../pyplot/core/ml/contracts/config.mjs';
import {closeFinalTest,emptyLedger,finalTestStatus,isRecorded,openFinalTest,readMLLedger,testRowsHash} from '../pyplot/core/ml/contracts/ledger.mjs';
import {LIMIT_BASIS,LIMITS} from '../pyplot/core/ml/contracts/limits.mjs';
import {createRunTracker,makeFinalTestRequest,makeRunRequest,readEvent,readRequest,transferList} from '../pyplot/core/ml/contracts/messages.mjs';
import {isLive,matchScoringColumns,readMLModel} from '../pyplot/core/ml/contracts/model.mjs';
import {blanksIn,CELL,matchProjection,projectionFingerprint,readMLProjection} from '../pyplot/core/ml/contracts/projection.mjs';
import {finishResult,isStale,readMLResult} from '../pyplot/core/ml/contracts/result.mjs';
import {makeRunContext} from '../pyplot/core/ml/contracts/run-context.mjs';
import {holdoutShare,matchSplitPlan,readMLSplitPlan,splitFingerprint} from '../pyplot/core/ml/contracts/split-plan.mjs';

const root=new URL('../',import.meta.url),json=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
const folder='tests/fixtures/pyplot-reference/ml/contracts/';
const small=await json(folder+'small-ridge.json'),capabilities=await json(folder+'r1-capabilities.json');
const spike=await json('scripts/pyplot-ml-experiments/runtime/verification.json');
const manifest=readMLCapabilities(capabilities),source={datasetId:'dataset-1',version:3},zero='0'.repeat(64);
const refused=(action,code,message)=>assert.throws(action,error=>error.name==='DataError'&&error.code==='ML_CONTRACT_'+code&&message.test(error.message)||assert.fail(`${error.code}: ${error.message}`));

const step=(id,method,settings={},tune={})=>({id,method,methodVersion:1,settings,tune});
function config(change=()=>{}){
 const value={kind:'ml-config',schemaVersion:1,analysisId:'analysis-1',revision:1,source:{...source},task:'regression',
  roles:{target:'strength',predictors:[{columnId:'carbon',as:'numeric'},{columnId:'finish',as:'numeric'},{columnId:'line',as:'category'}],group:'heat',time:null,weight:null,identifiers:[],excluded:['result','time']},
  policies:{missingTarget:'exclude',missingRole:'exclude',invalidPredictor:'reject',censored:'reject'},split:{method:'grouped',testPercent:20,folds:4,seed:1,gapDays:0,rowsAreIndependent:false},
  pipeline:{numeric:[step('fill','fill-number',{strategy:'median'}),step('scale','standardize')],category:[step('label','fill-category',{label:'Missing'}),step('encode','one-hot',{minRows:1,dense:false})],features:[],
   model:step('model','ridge',{alpha:1},{alpha:[.1,100]}),targetTransform:null},
  measure:'rmse',search:{mode:'grid',candidates:3},budget:{seconds:60}};
 change(value);return value;
}
const setups={
 grouped:()=>{},
 'grouped-ordered':value=>{value.split.method='grouped-ordered';value.split.gapDays=1;value.roles.time='time';value.roles.excluded=['result'];},
 ordered:value=>{value.split.method='ordered';value.roles.time='time';value.roles.group=null;value.roles.excluded=['result','heat'];},
 random:value=>{value.split.method='random';value.split.rowsAreIndependent=true;value.roles.group=null;value.roles.excluded=['result','time','heat'];},
 stratified:value=>{Object.assign(value,{task:'classification',measure:'log-loss'});value.split.method='stratified';value.split.rowsAreIndependent=true;Object.assign(value.roles,{target:'result',group:null,excluded:['strength','time','heat']});value.pipeline.model=step('model','logistic',{c:1},{c:[.1,10]});value.pipeline.category[1].settings.dense=true;}
};
const names=value=>[...new Set(value.filter(item=>item!==null))].sort();
function column(columnId){
 const values=small.columns[columnId];
 if(['heat','line','result'].includes(columnId)){const levels=names(values);return {columnId,type:'category',codes:Uint32Array.from(values,item=>levels.indexOf(item)+1),flags:Uint8Array.from(values,item=>item===null?CELL.missing:CELL.value),levels};}
 return {columnId,type:columnId==='time'?'time':'number',values:Float64Array.from(values,item=>item??NaN),flags:Uint8Array.from(values,item=>item===null?CELL.missing:CELL.value)};
}
function projection(settings,change=()=>{}){
 const {roles}=settings,used=[roles.target,...roles.predictors.map(item=>item.columnId),roles.group,roles.time,roles.weight].filter(Boolean),rowCount=small.columns.heat.length;
 const value={kind:'ml-projection',schemaVersion:1,source:{...source},rowCount,sourceRowCount:rowCount,rowIds:Array.from({length:rowCount},(_,row)=>'rows:'+row),filter:null,excluded:[],columns:used.map(column)};
 change(value);return value;
}
const positions=list=>Uint32Array.from(list);
function plan(method,data,settings,change=()=>{}){
 const split=small.splits[method];
 const value={kind:'ml-split-plan',schemaVersion:1,source:{...source},projection:projectionFingerprint(data),method,seed:settings.split.seed,gapDays:settings.split.gapDays,
  holdout:{train:positions(split.holdout.train),test:positions(split.holdout.test)},folds:split.folds.map(fold=>({train:positions(fold.train),check:positions(fold.check)}))};
 change(value);return value;
}
const limits={seconds:60,resultBytes:1e6};
/** One checked request with its context. Each argument can change one part before it is read. */
function run(method='grouped',{settings:changeSettings=()=>{},data:changeData=()=>{},split:changeSplit=()=>{},manifest:own=manifest,limits:asked=limits,runId='run-1'}={}){
 const settings=readMLConfig(config(value=>{setups[method](value);changeSettings(value);})),data=readMLProjection(projection(settings,changeData)),split=readMLSplitPlan(plan(method,data,settings,changeSplit));
 const request=()=>makeRunRequest({epoch:7,runId,config:settings,projection:data,split,manifest:own,limits:asked});
 return {settings,data,split,request,context:()=>makeRunContext({config:settings,projection:data,split,manifest:own})};
}
const event=(type,rest={},runId='run-1')=>({protocol:1,epoch:7,runId,type,...rest});
/** A tracker that has accepted the run, ready for an answer. */
function started(options){
 const {request,context}=run('grouped',options),asked=request(),tracker=createRunTracker(asked,context());
 assert.ok(tracker.accept(event('accepted',{hashes:asked.hashes})));return tracker;
}
const mean=values=>values.reduce((sum,value)=>sum+value/values.length,0);
/** The scikit-learn output of small-ridge.json as a result. */
function result(change=()=>{}){
 const {request}=run(),{hashes}=request(),strength=small.columns.strength,{holdout}=small.splits.grouped;
 const value={kind:'ml-result',schemaVersion:1,resultId:'result-1',revision:1,runId:'run-1',state:'selected',finishedAt:'2026-12-30T03:00:00.000Z',source:{...source},task:'regression',
  config:hashes.config,projection:hashes.projection,split:hashes.split,runtime:structuredClone(capabilities.runtime),rows:{train:holdout.train.length,test:holdout.test.length,leftOut:0},measure:{id:'rmse',better:'lower'},
  trials:small.trials.map((trial,index)=>({id:'trial-'+(index+1),settings:{model:{alpha:trial.alpha}},folds:trial.folds.map(score=>({value:score,reason:null})),mean:{value:trial.mean,reason:null},seconds:.1})),trialsPlanned:3,selected:'trial-1',
  features:small.features.map(name=>({name,from:[/line/.test(name)?'line':/carbon/.test(name)?'carbon':'finish']})),featuresTotal:small.features.length,
  predictions:[{from:'folds',total:holdout.train.length,rows:[...small.foldPredictions.rows],actual:small.foldPredictions.rows.map(row=>strength[row]),predicted:[...small.foldPredictions.predicted]}],
  finalTest:null,modelId:'model-1',warnings:[]};
 change(value);return value;
}
const answered=(change,options)=>{const tracker=started(options);return {event:tracker.accept(event('completed',{result:result(change)})),tracker};};
const finalScores=()=>['rmse','mae','r2'].map(measure=>({measure,score:{value:small.finalTest[measure],reason:null}}));
function finalPredictions(){const rows=small.splits.grouped.holdout.test;return {from:'final-test',total:rows.length,rows,actual:rows.map(row=>small.columns.strength[row]),predicted:small.finalTest.predicted};}

test('real scikit-learn output passes the whole chain, for every way of splitting',()=>{
 for(const method of Object.keys(SPLIT_METHODS)){
  const {request:make,context}=run(method),request=make();
  assert.equal(request.type,'run');
  assert.deepEqual(readRequest(structuredClone(request),capabilities).hashes,request.hashes,method);
  assert.ok(createRunTracker(request,context()).accept(event('accepted',{hashes:request.hashes})));
 }
 assert.ok(answered().event);
 const kept=readMLResult(result());
 assert.equal(kept.trials[0].mean.value,mean(small.trials[0].folds));
 assert.equal(small.best,.1);
 assert.deepEqual(readMLResult(JSON.parse(JSON.stringify(kept))),kept);
});
test('results from the ML02 browser runs fit the result contract without changes',()=>{
 let count=0;
 for(const browser of spike.results)for(const fit of browser.fits.filter(item=>'r2' in item.metrics)){
  const rows=fit.predictions.length,test=Number(fit.id.split('/')[1])*.2;
  const value=result(item=>{Object.assign(item,{trials:[{id:'trial-1',settings:{},folds:[{value:fit.metrics.mae,reason:null}],mean:{value:fit.metrics.mae,reason:null},seconds:fit.fitMs.p50/1000}],trialsPlanned:1,measure:{id:'mae',better:'lower'},
   rows:{train:test*4,test,leftOut:0},featuresTotal:fit.encodedWidth,predictions:[{from:'folds',total:test,rows:Array.from({length:rows},(_,row)=>row),actual:fit.predictions,predicted:fit.predictions}]});});
  assert.deepEqual(readMLResult(value).predictions[0].predicted,fit.predictions);count++;
  assert.ok(test*5*fit.encodedWidth<=LIMITS.encodedCells,fit.id);
 }
 assert.equal(count,42);
});
test('every measured limit comes from ML02, and every other limit says it was chosen',()=>{
 const evidence=JSON.stringify(spike.results[0].fits.map(item=>item.id)),widest=Math.max(...spike.results[0].fits.map(item=>Number(item.id.split('/')[1])*item.encodedWidth));
 assert.match(evidence,/ridge\/10000/);assert.equal(LIMITS.rows,10000);
 assert.equal(LIMITS.encodedCells,widest);
 assert.equal(LIMITS.cells*8,spike.results[0].transfer.bytes);
 assert.equal(LIMITS.explainedRows,Math.max(...spike.results[0].explain.map(item=>item.shape[0])));
 for(const [name,{basis,evidence:why}] of Object.entries(LIMIT_BASIS))assert.ok(['measured','chosen'].includes(basis)&&why,name);
 const ids=new Set(spike.results.flatMap(item=>item.fits.map(fit=>fit.id)));
 for(const method of capabilities.methods.filter(item=>item.evidence.startsWith('scripts/')))assert.ok(ids.has(method.evidence.split(': ')[1]),method.id);
});
test('a pipeline from the ML03 prototype can be expressed, and the prototype file itself is not accepted',async()=>{
 const {initialState,toRecipe}=await import('../scripts/pyplot-ml-experiments/ux/model.mjs'),recipe=toRecipe(initialState());
 refused(()=>readMLConfig(recipe),'INVALID',/not a ml-config/);
 const map={'impute-number':['fill-number',item=>({strategy:item.strategy})],'scale-standard':['standardize',()=>({})],'impute-category':['fill-category',()=>({label:'Missing'})],'one-hot':['one-hot',item=>({minRows:item.minFrequency,dense:false})],ridge:['ridge',item=>({alpha:item.alpha})]};
 const convert=item=>step(item.id,map[item.type][0],map[item.type][1](item.settings)),by=role=>Object.keys(recipe.roles).filter(id=>recipe.roles[id]===role);
 const value=readMLConfig(config(item=>{
  item.roles={target:by('target')[0],predictors:by('predictor').map(columnId=>({columnId,as:['line','grade'].includes(columnId)?'category':'numeric'})),group:by('group')[0],time:null,weight:null,identifiers:by('identifier'),excluded:by('exclude')};
  item.split={method:recipe.split.method,testPercent:recipe.split.testPercent,folds:recipe.split.folds,seed:recipe.split.seed,gapDays:recipe.split.gap,rowsAreIndependent:false};
  for(const lane of ['numeric','category','features'])item.pipeline[lane]=recipe.lanes[lane].map(convert);
  item.pipeline.model=convert(recipe.lanes.model[0]);item.measure=recipe.score;item.search={mode:'fixed',candidates:1};
 }));
 assert.deepEqual(checkCapabilities(value,manifest,{rows:1200,blanks:{numeric:true,category:true}}).problems,[]);
});

test('the configuration hash changes only when the answer could',()=>{
 const base=configHash(readMLConfig(config())),with_=change=>configHash(readMLConfig(config(change)));
 const neutral=[v=>{v.analysisId='other';},v=>{v.revision=9;},v=>{v.pipeline.model.id='renamed';},v=>{v.budget.seconds=5;},v=>{v.roles.excluded=['time'];v.roles.identifiers=['result'];}];
 const changing=[v=>{v.source.version=4;},v=>{v.split.seed=2;},v=>{v.split.folds=5;},v=>{v.measure='mae';},v=>{v.pipeline.model.settings.alpha=2;},v=>{v.pipeline.model.tune.alpha=[.1,50];},
  v=>{v.pipeline.numeric.reverse();},v=>{v.roles.predictors.reverse();},v=>{v.policies.censored='use-limit';},v=>{v.policies.invalidPredictor='treat-as-blank';},v=>{v.policies.missingRole='reject';},v=>{v.pipeline.model.methodVersion=2;},v=>{v.search.candidates=4;}];
 for(const change of neutral)assert.equal(with_(change),base,String(change));
 const hashes=changing.map(with_);
 assert.equal(new Set([base,...hashes]).size,changing.length+1);
 const shuffled=Object.fromEntries(Object.entries(config()).reverse());
 assert.equal(configHash(readMLConfig(shuffled)),base);
 assert.equal(canonical({b:1,a:[{d:2,c:3}]}),'{"a":[{"c":3,"d":2}],"b":1}');
});
test('a layout can never change the configuration, and may name only real steps',()=>{
 const settings=readMLConfig(config()),layout={kind:'ml-layout',schemaVersion:1,analysisId:'analysis-1',selected:'model',collapsed:['fill'],zoom:1};
 assert.equal(readMLLayout(layout,settings).selected,'model');
 refused(()=>readMLLayout({...layout,selected:'gone'},settings),'MISMATCH',/does not exist/);
 refused(()=>readMLLayout({...layout,analysisId:'other'},settings),'MISMATCH',/another analysis/);
 refused(()=>readMLConfig(config(v=>{v.zoom=1;})),'INVALID',/unknown field: zoom/);
});
test('unsafe or unclear configurations are refused',()=>{
 const cases=[
  [v=>{v.roles.group='strength';},/only one role/],[v=>{v.roles.group=null;},/needs a group/],[v=>{v.split.method='grouped-ordered';},/needs a time/],
  [v=>{setups.random(v);v.split.rowsAreIndependent=false;},/rows are independent/],[v=>{setups.random(v);v.split.method='stratified';},/class target/],[v=>{v.split.gapDays=1;},/time order/],
  [v=>{v.pipeline.numeric[1].id='fill';},/share a name/],[v=>{v.search={mode:'fixed',candidates:1};},/need a search/],[v=>{v.pipeline.model.tune={};},/at least one tuned/],[v=>{v.search.candidates=1;},/two or more/],
  [v=>{v.pipeline.model.tune={depth:[1,2]};},/fixed value/],[v=>{v.pipeline.model.tune.alpha=[5,1];},/must rise/],[v=>{v.pipeline.model.method='sklearn.linear_model:Ridge';},/short lowercase name/],
  [v=>{v.pipeline.model.settings.alpha=NaN;},/finite/],[v=>{v.pipeline.model.settings.run={};},/text of/],[v=>{v.split.folds=2.5;},/whole number/],[v=>{v.split.seed=-1;},/whole number/],[v=>{delete v.budget;},/missing budget/],
  [v=>{v.roles.excluded=['time','time'];},/repeated entry/],[v=>{v.pipeline.model.settings=[];},/plain record/],
  [v=>{setups.stratified(v);v.pipeline.targetTransform=step('target','log1p');},/Only an amount/],
  [v=>{v.roles.predictors=[];},/list of 1 or more/],[v=>{v.pipeline.model=[v.pipeline.model];},/plain record/],[v=>{Object.setPrototypeOf(v.split,{folds:3});},/plain record/]
 ];
 for(const [change,message] of cases)refused(()=>readMLConfig(config(change)),'INVALID',message);
 const text=JSON.stringify(config()).replace('"settings":{"alpha":1}','"settings":{"__proto__":1}');
 refused(()=>readMLConfig(JSON.parse(text)),'INVALID',/name that is not allowed/);
 refused(()=>readMLConfig(config(v=>{v.pipeline.model.settings=Object.fromEntries(Array.from({length:31},(_,i)=>['s'+i,1]));})),'LIMIT',/more than 30/);
 refused(()=>dictionary(flag,{max:1})(new Map(),'x'),'INVALID',/plain record/);
 for(const value of [NaN,Infinity,undefined,{a:undefined}])refused(()=>canonical(value),'INVALID',/cannot be stored/);
 refused(()=>readMLConfig(config(v=>{v.roles.excluded=Array.from({length:200},(_,i)=>String(i).padEnd(2000,'é'));})),'LIMIT',/larger than 262144 bytes/);
 refused(()=>readMLConfig(config(v=>{v.roles.predictors=Array.from({length:101},(_,i)=>({columnId:'c'+i,as:'numeric'}));})),'LIMIT',/more than 100/);
});
test('only known versions open, and a newer one is named as newer',()=>{
 for(const [read,value] of [[readMLConfig,config()],[readMLResult,result()],[readMLLedger,{kind:'ml-ledger',schemaVersion:1,entries:[]}],[readMLCapabilities,capabilities]]){
  refused(()=>read({...value,schemaVersion:2}),'VERSION',/newer version of PyPlot/);
  for(const schemaVersion of [0,'1',1.5,undefined])refused(()=>read({...value,schemaVersion}),'VERSION',/no valid version/);
  refused(()=>read({...value,kind:'other'}),'INVALID',/This is not/);refused(()=>read(null),'INVALID',/This is not/);
 }
 // When version 2 arrives without a way to read version 1, version 1 is refused and not guessed at.
 refused(()=>contract('x',{2:value=>value})({kind:'x',schemaVersion:1}),'VERSION',/too old to open/);
 const migrating=contract('x',{1:()=>'moved',2:()=>'current'});
 assert.equal(migrating({kind:'x',schemaVersion:1}),'moved');assert.equal(migrating({kind:'x',schemaVersion:2}),'current');
});

test('data keeps every blank and limit visible, and counts every row left out',()=>{
 const settings=readMLConfig(config()),bad=(change,message,code='INVALID')=>refused(()=>readMLProjection(projection(settings,change)),code,message);
 const finish=v=>v.columns.find(item=>item.columnId==='finish');
 assert.equal(readMLProjection(projection(settings)).columns[2].flags[7],CELL.missing);
 bad(v=>{finish(v).flags[7]=CELL.value;},/does not match its marker/);
 bad(v=>{finish(v).values[0]=Infinity;},/does not match its marker/);
 bad(v=>{finish(v).flags[0]=CELL.missing;},/does not match its marker/);
 bad(v=>{finish(v).flags[0]=9;},/does not match its marker/);
 bad(v=>{finish(v).values=finish(v).values.slice(1);},/one value for each row/);
 bad(v=>{finish(v).values=Array.from(finish(v).values);},/must be a Float64Array/);
 const line=v=>v.columns.find(item=>item.columnId==='line');
 bad(v=>{line(v).codes[0]=9;},/does not match its marker/);bad(v=>{line(v).codes[0]=0;},/does not match its marker/);bad(v=>{line(v).flags[0]=CELL.missing;},/does not match its marker/);bad(v=>{line(v).codes[0]=0;line(v).flags[0]=CELL.below;},/does not match its marker/);
 const both=readMLProjection(projection(settings,v=>{line(v).codes[0]=0;line(v).flags[0]=CELL.invalid;}));
 assert.deepEqual([both.columns.find(item=>item.columnId==='line').flags[0],both.columns.find(item=>item.columnId==='line').flags[12]],[CELL.invalid,CELL.missing]);
 bad(v=>{v.rowIds[1]=v.rowIds[0];},/share a label/);bad(v=>{v.rowIds.pop();},/list of 120 or more/);
 bad(v=>{v.sourceRowCount=130;},/do not add up/);bad(v=>{v.sourceRowCount=130;v.excluded=[{reason:'filtered',count:10}];},/need the filter/);
 bad(v=>{v.columns.push(v.columns[0]);},/included twice/);bad(v=>{v.columns[0].type='constructor';},/unknown type/);
 bad(v=>{v.sourceRowCount=122;v.excluded=[{reason:'missing-target',count:1},{reason:'missing-target',count:1}];},/listed twice/);
 bad(v=>{v.rowCount=10001;},/whole number from 1 to 10000/);
 bad(v=>{v.rowCount=10000;v.columns=Array(31).fill(0);},/more than 300000 cells/,'LIMIT');
 const kept=readMLProjection(projection(settings,v=>{v.sourceRowCount=132;v.excluded=[{reason:'filtered',count:10},{reason:'missing-target',count:2}];v.filter=zero;}));
 assert.equal(kept.excluded[1].count,2);
 // The contract keeps its own copy, so a later change to the caller's array cannot reach it.
 const raw=projection(settings),copy=readMLProjection(raw);raw.columns[0].values[0]=-1;assert.notEqual(copy.columns[0].values[0],-1);
});
test('data must be exactly what the configuration chose',()=>{
 const match=(setup,change,message,code='MISMATCH')=>{const settings=readMLConfig(config(setup));refused(()=>matchProjection(readMLProjection(projection(settings,change)),settings),code,message);};
 match(()=>{},v=>{v.source.version=4;},/another worksheet version/);
 match(()=>{},v=>{v.columns.pop();},/missing or has the wrong type/);
 match(()=>{},v=>{v.columns.push(column('result'));},/not chosen/);
 match(()=>{},v=>{v.columns[0].values[0]=NaN;v.columns[0].flags[0]=CELL.missing;},/usable target/,'INVALID');
 match(()=>{},v=>{const item=v.columns.find(value=>value.columnId==='heat');item.codes[0]=0;item.flags[0]=CELL.missing;},/usable group/,'INVALID');
 match(()=>{},v=>{v.columns.find(item=>item.columnId==='finish').flags[0]=CELL.below;},/detection limit/);
 match(v=>{v.policies.censored='use-half-limit';},v=>{v.columns.find(item=>item.columnId==='finish').flags[0]=CELL.above;},/Half the limit/);
 match(()=>{},v=>{const item=v.columns.find(value=>value.columnId==='finish');item.flags[0]=CELL.invalid;item.values[0]=NaN;},/invalid predictor values/);
 match(setups.stratified,v=>{v.columns[0].levels.push('Unused');},/class that no row has/,'INVALID');
 const weighted=v=>{v.roles.predictors.splice(1,1);v.roles.weight='finish';v.pipeline.numeric=[];};
 match(weighted,()=>{},/usable weight/,'INVALID');
 match(weighted,v=>{const item=v.columns.find(value=>value.columnId==='finish');item.values.fill(1);item.flags.fill(0);item.values[3]=-1;},/zero or more/,'INVALID');
 match(setups.stratified,v=>{v.columns[0].codes.fill(1);},/2 to 50 classes/,'INVALID');
 const allowed=readMLConfig(config(v=>{v.policies.censored='use-limit';}));
 assert.ok(matchProjection(readMLProjection(projection(allowed,v=>{v.columns.find(item=>item.columnId==='finish').flags[0]=CELL.below;})),allowed));
});
test('the data fingerprint notices any change',()=>{
 const settings=readMLConfig(config()),make=change=>projectionFingerprint(readMLProjection(projection(settings,change))),base=make();
 assert.equal(make(),base);
 const changes=[v=>{v.columns[0].values[5]+=1e-9;},v=>{v.rowIds.reverse();},v=>{v.columns.reverse();},v=>{v.source.version=4;},v=>{const c=v.columns.find(item=>item.columnId==='line');c.levels=['A','B','C'];},v=>{const c=v.columns.find(item=>item.columnId==='line');c.codes[0]=0;c.flags[0]=CELL.missing;},v=>{const c=v.columns.find(item=>item.columnId==='line');c.codes[0]=0;c.flags[0]=CELL.invalid;}];
 assert.equal(new Set([base,...changes.map(make)]).size,changes.length+1);
 assert.notEqual(fingerprint({},[new Uint8Array([1]),new Uint8Array([2])]),fingerprint({},[new Uint8Array([1,2])]));
});

const move=(from,to,row)=>[from.filter(item=>item!==row),Uint32Array.from([...to,row]).sort()];
/** Expects a plan to be refused after one change. */
function badSplit(method,change,message,code='INVALID',settings){
 const {settings:own,data}=run(method,{settings});refused(()=>matchSplitPlan(readMLSplitPlan(plan(method,data,own,change)),own,data,projectionFingerprint(data)),code,message);
}
test('a split that leaks, overlaps or skips rows is refused',()=>{
 badSplit('grouped',v=>{[v.holdout.train,v.holdout.test]=move(v.holdout.train,v.holdout.test,0);},/same group in training and scoring/);
 badSplit('grouped',v=>{const f=v.folds[0];[f.train,f.check]=move(f.train,f.check,f.train[0]);},/same group in training and scoring/);
 badSplit('grouped',v=>{v.holdout.test=positions([0,...v.holdout.test]);},/both training and scoring/);
 badSplit('grouped',v=>{v.holdout.test=v.holdout.test.slice(1);},/only part of a group/);
 badSplit('grouped',v=>{v.folds[0].train=v.folds[0].train.slice(1);},/only part of a group/);
 badSplit('random',v=>{v.folds[0].check=positions([...v.folds[0].check,v.holdout.test[0]].sort((a,b)=>a-b));},/held-back row/);
 badSplit('grouped',v=>{v.holdout.test=v.holdout.test.slice(5);},/leaves rows out/);
 badSplit('grouped',v=>{v.holdout.test=positions([...v.holdout.test.slice(0,-1),500]);},/does not exist/);
 badSplit('grouped',v=>{v.folds[1]=v.folds[0];},/more than one fold/);
 badSplit('random',v=>{v.folds[0].train=v.folds[0].train.slice(1);},/A fold leaves rows out/);
 badSplit('grouped',v=>{v.holdout.train=positions([1,1]);},/rising order/);badSplit('grouped',v=>{v.holdout.train=positions([]);},/list of row positions/);badSplit('grouped',v=>{v.holdout.train=[1,2];},/list of row positions/);
 badSplit('grouped',v=>{v.holdout.train=Uint32Array.from({length:10001},(_,row)=>row);},/too many rows/,'LIMIT');
 // Every fold is complete here, but one row only ever trains.
 badSplit('random',v=>{const f=v.folds[0],row=f.check[0];[f.check,f.train]=move(f.check,f.train,row);},/never checked/);
 badSplit('grouped',v=>{v.seed=2;},/does not follow/,'MISMATCH');badSplit('grouped',v=>{v.folds.pop();},/does not follow/,'MISMATCH');badSplit('grouped',v=>{v.projection=zero;},/other data/,'MISMATCH');
 badSplit('grouped-ordered',v=>{const f=v.folds[0];[f.train,f.check]=[f.check,f.train];},/without a reason|not earlier|outside its own/);
 badSplit('ordered',v=>{[v.holdout.train,v.holdout.test]=[v.holdout.test,v.holdout.train];},/held-back row/);
 // The heats are two days apart, less four hours, so a two-day gap cannot be kept.
 badSplit('grouped-ordered',()=>{},/not earlier/,'INVALID',v=>{v.split.gapDays=2;});
 const {settings,data}=run('grouped',{data:v=>{const item=v.columns.find(value=>value.columnId==='finish');for(const row of small.splits.grouped.folds[0].train){item.values[row]=NaN;item.flags[row]=CELL.missing;}}});
 refused(()=>matchSplitPlan(readMLSplitPlan(plan('grouped',data,settings)),settings,data,projectionFingerprint(data)),'INVALID',/Fold 1 has a predictor with no usable training values/);
});
test('T01: the final test must be about the size that was asked for',()=>{
 for(const method of Object.keys(SPLIT_METHODS))badSplit(method,()=>{},/final test (?:holds|covers) \d+ .*as requested/,'INVALID',v=>{v.split.testPercent=50;});
 for(const testPercent of [15,26,30])badSplit('grouped',()=>{},/not about/,'INVALID',v=>{v.split.testPercent=testPercent;});
 // 24 rows were asked for. Heats of 5 rows cannot give that, so 20 or 25 are both fair and 30 is not.
 const regroup=(heats,percent=20)=>{const held=row=>heats.includes(Math.floor(row/5)),all=Array.from({length:120},(_,row)=>row),train=all.filter(row=>!held(row)),kept=[...new Set(train.map(row=>Math.floor(row/5)))];
  return [v=>{v.holdout={train:positions(train),test:positions(all.filter(held))};v.folds=[0,1,2,3].map(fold=>{const inFold=row=>kept.indexOf(Math.floor(row/5))%4===fold;return {train:positions(train.filter(row=>!inFold(row))),check:positions(train.filter(inFold))};});},v=>{v.split.testPercent=percent;}];};
 const fits=(heats,percent)=>{const [split,settings]=regroup(heats,percent),{settings:own,data}=run('grouped',{settings});return ()=>matchSplitPlan(readMLSplitPlan(plan('grouped',data,own,split)),own,data,projectionFingerprint(data));};
 assert.ok(fits([0,5,9,13,17])());assert.ok(fits([0,5,9,13])());
 refused(fits([0,5,9]),'INVALID',/holds 15 rows/);refused(fits([0,1,5,9,13,17]),'INVALID',/holds 30 rows/);
 // One row at a time, only rounding is allowed.
 badSplit('random',v=>{const row=v.holdout.test[0];[v.holdout.test,v.holdout.train]=move(v.holdout.test,v.holdout.train,row);for(const [i,f] of v.folds.entries())i?f.train=positions([...f.train,row].sort((a,b)=>a-b)):f.check=positions([...f.check,row].sort((a,b)=>a-b));},/holds 23 rows/);
});
test('one group can be too large for the request, and that is said instead of being hidden',()=>{
 // One heat holds 40 of 120 rows, so a 10% test made of it alone would be more than three times too large.
 const big=v=>{const item=v.columns.find(value=>value.columnId==='heat');item.codes.fill(1,0,40);item.levels=['A',...Array.from({length:23},(_,i)=>'B'+i)];for(let row=40;row<120;row++)item.codes[row]=2+Math.floor((row-40)/5);};
 const {settings,data}=run('grouped',{settings:v=>{v.split.testPercent=10;},data:big}),group=row=>row<40?0:1+Math.floor((row-40)/5),rest=Array.from({length:80},(_,i)=>i+40);
 const value=plan('grouped',data,settings,v=>{v.holdout={train:positions(rest),test:positions(Array.from({length:40},(_,i)=>i))};v.folds=[0,1,2,3].map(f=>({train:positions(rest.filter(r=>group(r)%4!==f)),check:positions(rest.filter(r=>group(r)%4===f))}));});
 refused(()=>matchSplitPlan(readMLSplitPlan(value),settings,data,projectionFingerprint(data)),'INVALID',/holds 40 rows, not about 12 as requested$/);
 // Three groups of 40 cannot give 12 rows at all, and the message says why.
 const three=run('grouped',{settings:v=>{v.split.testPercent=10;v.split.folds=2;},data:v=>{const item=v.columns.find(other=>other.columnId==='heat');item.levels=['A','B','C'];item.codes=Uint32Array.from({length:120},(_,row)=>1+Math.floor(row/40));}}),third=from=>Array.from({length:40},(_,i)=>from+i);
 const only=plan('grouped',three.data,three.settings,v=>{v.holdout={train:positions(third(0).concat(third(40))),test:positions(third(80))};v.folds=[[0,40],[40,0]].map(([a,b])=>({train:positions(third(a)),check:positions(third(b))}));});
 refused(()=>matchSplitPlan(readMLSplitPlan(only),three.settings,three.data,projectionFingerprint(three.data)),'INVALID',/No choice of whole groups comes close enough: the largest group has 40 rows/);
});
test('T02: a time order split may leave out only rows in the gap or groups cut in two',()=>{
 for(const method of ['ordered','grouped-ordered']){
  const free=v=>{v.split.gapDays=0;},drop=5;
  badSplit(method,v=>{v.holdout.train=v.holdout.train.slice(drop);v.folds.forEach(f=>{f.train=f.train.filter(row=>row>=drop);});},/The final test leaves out training rows without a reason/,'INVALID',free);
  badSplit(method,v=>{v.folds[2].train=v.folds[2].train.slice(drop);},/Fold 3 leaves out training rows without a reason/,'INVALID',free);
  badSplit(method,v=>{v.folds[1].check=v.folds[1].check.slice(0,-drop);},/Fold 2 leaves out rows it should score/,'INVALID',free);
  badSplit(method,v=>{v.holdout.test=v.holdout.test.slice(0,-drop);},/The final test leaves out rows it should score/,'INVALID',free);
  badSplit(method,v=>{v.folds.reverse();},/not in time order/,'INVALID',free);
  badSplit(method,v=>{v.folds[0]={train:v.folds[0].train.slice(0,5),check:positions([...v.folds[0].train.slice(5),...v.folds[0].check])};},/Fold 1 checks \d+ rows/,'INVALID',free);
 }
 // With a gap, exactly the rows inside it are missing. Hours apart, a gap of half a day touches rows but not whole heats.
 const gap=v=>{v.split.gapDays=3;},hour=3600000,trim=v=>{const time=small.columns.time,first=Math.min(...Array.from(v.holdout.test,row=>time[row])),keep=(rows,from)=>rows.filter(row=>time[row]+72*hour<from);
  v.holdout.train=keep(v.holdout.train,first);const rows=v.holdout.train,block=Math.floor(rows.length/5),start=rows.length-4*block;
  v.folds=[0,1,2,3].map(f=>{const check=rows.slice(start+f*block,start+(f+1)*block);return {check,train:keep(rows,time[check[0]])};});};
 const {settings,data}=run('ordered',{settings:gap}),good=plan('ordered',data,settings,trim),check=value=>matchSplitPlan(readMLSplitPlan(value),settings,data,projectionFingerprint(data));
 assert.ok(120-good.holdout.train.length-good.holdout.test.length>0);assert.ok(check(good));
 refused(()=>check({...good,holdout:{...good.holdout,train:good.holdout.train.slice(1)}}),'INVALID',/without a reason|held-back/);
 // A heat that runs across the cut must be left out whole, and nothing else may be.
 const across=run('grouped-ordered',{settings:v=>{v.split.gapDays=0;},data:v=>{v.columns.find(item=>item.columnId==='time').values[94]=small.columns.time[97];}});
 const cutTwo=plan('grouped-ordered',across.data,across.settings,v=>{v.holdout.train=v.holdout.train.filter(row=>row<90);const heats=(from,to)=>positions(Array.from({length:(to-from)*5},(_,i)=>from*5+i));v.folds=[[3,7],[7,11],[11,15],[15,18]].map(([from,to])=>({train:heats(0,from),check:heats(from,to)}));}),place=value=>matchSplitPlan(readMLSplitPlan(value),across.settings,across.data,projectionFingerprint(across.data));
 assert.ok(place(cutTwo));
 refused(()=>place(plan('grouped-ordered',across.data,across.settings)),'INVALID',/not earlier/);
});
/** A grouped time order split of 120 rows. `cut` and `starts` are times in hours; which rows train, count or drop out follows from the rules. */
function inTime({groups=Array.from({length:120},(_,row)=>row),time=Array.from({length:120},(_,row)=>row),percent=20,gapHours=0,cut,starts,ordered=false}){
 const method=ordered?'ordered':'grouped-ordered',labels=[...new Set(groups)],hour=3600000,settings=readMLConfig(config(v=>{setups[method](v);v.split.testPercent=percent;v.split.gapDays=gapHours/24;}));
 const data=readMLProjection(projection(settings,v=>{for(const item of v.columns){if(item.columnId==='heat'){item.levels=labels.map(name=>'G'+name);item.codes=Uint32Array.from(groups,name=>labels.indexOf(name)+1);}if(item.columnId==='time')item.values=Float64Array.from(time,value=>value*hour);}}));
 const part=(rows,from,to)=>{const of=row=>rows.filter(other=>ordered?other===row:groups[other]===groups[row]).map(other=>time[other]);
  return {train:positions(rows.filter(row=>Math.max(...of(row))+gapHours<from)),score:positions(rows.filter(row=>Math.min(...of(row))>=from&&Math.max(...of(row))<to))};};
 const whole=part(Array.from({length:120},(_,row)=>row),cut,Infinity),folds=starts.map((from,i)=>part([...whole.train],from,starts[i+1]??Infinity));
 const value=plan(method,data,settings,v=>{v.holdout={train:whole.train,test:whole.score};v.folds=folds.map(({train,score})=>({train,check:score}));});
 return {value,match:()=>matchSplitPlan(readMLSplitPlan(value),settings,data,projectionFingerprint(data))};
}
const range=(from,to)=>Array.from({length:to-from},(_,i)=>from+i);
test('ML01-06: only rows that are really held back count toward the size of a final test',()=>{
 const starts=[16,36,56,76];
 // The audited case: 96 rows train, a group of 23 runs across the cut, and one row is held back.
 const audited={groups:[...range(0,96).map(row=>row>>2),...Array(23).fill('Z'),'last'],time:[...range(0,97),...range(98,120),97],cut:97,starts};
 const {value,match}=inTime(audited);assert.deepEqual([value.holdout.train.length,value.holdout.test.length],[96,1]);
 refused(match,'INVALID',/holds 1 rows, not about 24 as requested\. That is 0\.8% of all rows and 1% of the rows that remain\. 23 rows were left out because their group runs across the cut, and 0 because they are in the gap\. Move the cut: 24 rows is possible/);
 // With a group of 29 the choice is 1 or 30 rows. Both are nearest, but only 30 is close enough, and only 30 is offered.
 const wide={groups:[...range(0,90),...Array(29).fill('Z'),'last'],time:[...range(0,91),...range(92,120),91],starts:[18,36,54,72]};
 refused(inTime({...wide,cut:91}).match,'INVALID',/holds 1 rows.*Move the cut: 30 rows is possible/);assert.ok(inTime({...wide,cut:90}).match());
 // The same data has a good split, with the cut before that group.
 const better=inTime({...audited,cut:96});assert.equal(better.value.holdout.test.length,24);assert.ok(better.match());
 // Left-out groups are fine when enough rows are still held back: 24 of 120, with 8 left out.
 const fair=inTime({groups:[...range(0,88),...Array(8).fill('Z'),...range(96,120)],time:[...range(0,95),110.5,...range(96,120)],cut:96,starts:[18,36,54,71]});
 assert.deepEqual([fair.value.holdout.train.length,fair.value.holdout.test.length],[88,24]);assert.ok(fair.match());
 // The nearest sizes on each side are both fair, and the next ones are not. Groups of 5 can give 20 or 25, not 24.
 const fives={groups:range(0,120).map(row=>Math.floor(row/5))};
 for(const [cut,from] of [[100,[20,40,60,80]],[95,[15,35,55,75]]])assert.ok(inTime({...fives,cut,starts:from}).match());
 refused(inTime({...fives,cut:105,starts:[20,40,60,85]}).match,'INVALID',/holds 15 rows.*Move the cut: 20 or 25 rows is possible/);
 refused(inTime({...fives,cut:90,starts:[15,30,50,70]}).match,'INVALID',/holds 30 rows.*Move the cut/);
 // Split tolerance: 33% of 120 is 40 rows, and one row at a time leaves no reason to miss it.
 refused(inTime({percent:30,cut:85,starts:[17,34,51,68],ordered:true}).match,'INVALID',/holds 35 rows, not about 36.*Move the cut: 36 rows is possible/);
});
test('ML01-06: left-out rows cannot hide a final test or training data that is too small',()=>{
 // Ten rows are held back and fourteen are in the gap: 24 late rows, but only ten of them are tested.
 refused(inTime({ordered:true,gapHours:14,cut:110,starts:[40,54,68,82]}).match,'INVALID',/holds 10 rows, not about 24.*0 rows were left out because their group runs across the cut, and 14 because they are in the gap/);
 // The right size with a short gap is accepted.
 assert.ok(inTime({ordered:true,gapHours:5,cut:96,starts:[18,36,54,72]}).match());
 // The held-back rows are right, but a group of 60 dropped out, so they are 40% of what is left.
 const time=range(0,120);time[95]=110.5;
 const starved=inTime({groups:range(0,120).map(row=>row>35&&row<96?'Z':row),time,cut:96,starts:[8,15,22,29]});assert.deepEqual([starved.value.holdout.train.length,starved.value.holdout.test.length],[36,24]);
 refused(starved.match,'INVALID',/20% of all rows and 40% of the rows that remain.*Too few rows remain for training/);
});
test('ML01-06: when no cut can give the size asked for, that is said and nothing weaker is used',()=>{
 // The last 60 rows are one group and one single row, so a final test can hold 1 or 60 rows but never about 24.
 const big={groups:[...range(0,60),...Array(59).fill('Z'),'last'],starts:[12,24,36,48]};
 refused(inTime({...big,time:[...range(0,61),...range(62,120),61],cut:61}).match,'INVALID',/holds 1 rows.*59 rows were left out.*No cut in time order can come close enough: the nearest sizes are 1 and 60 rows/);
 refused(inTime({...big,cut:60}).match,'INVALID',/holds 60 rows.*No cut in time order can come close enough/);
 // One group in everything late: a single possible size.
 refused(inTime({...big,groups:[...range(0,60),...Array(60).fill('Z')],cut:60}).match,'INVALID',/nearest sizes are 60 rows/);
});
test('ML01-06: left-out groups cannot leave a fold almost empty',()=>{
 const groups=range(0,120).map(row=>row>20&&row<40?'Q':row),time=range(0,120);time[21]=19.5;
 const thin=inTime({groups,time,cut:96,starts:[20,40,60,80]});assert.equal(thin.value.folds[0].check.length,1);
 refused(thin.match,'INVALID',/Fold 1 checks 1 rows, not about 19/);
});
test('the size of a final test is reported against all rows and against the rows that remain',()=>{
 assert.deepEqual(holdoutShare({train:88,test:24,leftOut:8}),{rows:24,eligible:120,retained:112,ofEligible:20,ofRetained:21.4});
 assert.deepEqual(holdoutShare(result().rows),{rows:25,eligible:120,retained:120,ofEligible:20.8,ofRetained:20.8});
 assert.equal(holdoutShare(run('ordered').context().rows).eligible,120);
});
test('ML01-07: a split must use every group and time role, whatever box is ticked',()=>{
 const roles=(group,time)=>v=>{v.roles.group=group?'heat':null;v.roles.time=time?'time':null;v.roles.excluded=[v.roles.target==='result'?'strength':'result',...(group?[]:['heat']),...(time?[]:['time'])];};
 const uses={grouped:[true,false],'grouped-ordered':[true,true],ordered:[false,true],random:[false,false],stratified:[false,false]};
 for(const method of Object.keys(SPLIT_METHODS))for(const group of [false,true])for(const time of [false,true])for(const ticked of [false,true]){
  const [needsGroup,needsTime]=uses[method],read=()=>readMLConfig(config(v=>{setups[method](v);roles(group,time)(v);v.split.rowsAreIndependent=ticked;})),name=[method,group,time,ticked].join();
  const independent=method==='random'||method==='stratified';
  if(needsGroup&&!group)refused(read,'INVALID',/needs a group column/);
  else if(needsTime&&!time)refused(read,'INVALID',/needs a time column/);
  else if(group&&!needsGroup)refused(read,'INVALID',time?/ignore the group column.*Choose a grouped split in time order, or remove the group role/:/ignore the group column.*Choose a grouped split, or remove the group role/);
  else if(time&&!needsTime)refused(read,'INVALID',needsGroup?/ignore the time column.*Choose a grouped split in time order, or remove the time role/:/ignore the time column.*Choose a split in time order, or remove the time role/);
  else if(independent&&!ticked)refused(read,'INVALID',/Confirm that the rows are independent/);
  else assert.ok(read(),name);
 }
 // The worker reads the configuration again, so a role added on the way is refused there too.
 const request=structuredClone(run('random').request());request.config.roles.group='heat';request.config.roles.excluded=['result','time'];
 refused(()=>readRequest(request,capabilities),'INVALID',/ignore the group column/);
 // A column kept only for information does not affect the split.
 assert.ok(run('random',{settings:v=>{v.roles.identifiers=['heat'];v.roles.excluded=['result','time'];}}).request());
 for(const method of ['grouped','grouped-ordered','ordered','random','stratified'])assert.ok(run(method).request(),method);
 badSplit('grouped',v=>{[v.holdout.train,v.holdout.test]=move(v.holdout.train,v.holdout.test,0);},/same group in training and scoring/);
});
test('ordinary ways of building a split are accepted for many shapes of data',()=>{
 // A small repeatable random source, so a failure can be replayed.
 let seed=42;const random=()=>{seed=Math.imul(seed^seed>>>15,seed|1);seed^=seed+Math.imul(seed^seed>>>7,seed|61);return ((seed^seed>>>14)>>>0)/4294967296;},pickOne=list=>list[Math.floor(random()*list.length)];
 const built={'grouped':0,'grouped-ordered':0,'ordered':0};let refusedCount=0;
 for(let round=0;round<240;round++){
  const method=Object.keys(built)[round%3],biggest=pickOne([1,3,8]),groups=[];while(groups.length<120)groups.push(...Array(1+Math.floor(random()*biggest)).fill(groups.length));groups.length=120;
  const names=[...new Set(groups)],percent=pickOne([10,20,33]),gapDays=method==='grouped'?0:pickOne([0,0,.5]),hour=3600000;
  // Groups may overlap in time, and moments may repeat.
  const time=groups.map((name,row)=>small.columns.time[0]+hour*Math.floor(row*4+(method==='grouped-ordered'?random()*6:0)));
  const settings=readMLConfig(config(v=>{setups[method](v);v.split.testPercent=percent;v.split.gapDays=gapDays;}));
  const data=readMLProjection(projection(settings,v=>{for(const item of v.columns){if(item.columnId==='heat'){item.levels=names.map(name=>'G'+name);item.codes=Uint32Array.from(groups,name=>names.indexOf(name)+1);}if(item.columnId==='time')item.values=Float64Array.from(time);}}));
  const all=time.map((_,row)=>row),unit=row=>method==='ordered'?row:groups[row],unitsIn=rows=>{const map=new Map();for(const row of rows)map.set(unit(row),[...map.get(unit(row))??[],row]);return [...map.values()];},wanted=120*percent/100;
  let holdout,folds;
  if(method==='grouped'){
   const test=[];for(const rows of unitsIn(all).sort(()=>random()-.5))if(test.length+rows.length<=wanted)test.push(...rows);
   const held=new Set(test),train=all.filter(row=>!held.has(row)),bins=[[],[],[],[]];
   for(const rows of unitsIn(train).sort((a,b)=>b.length-a.length))bins.sort((a,b)=>a.length-b.length)[0].push(...rows);
   holdout={train,test:test.sort((a,b)=>a-b)};folds=bins.map(bin=>({train:train.filter(row=>!bin.includes(row)),check:bin.sort((a,b)=>a-b)}));
  }else{
   const span=rows=>[Math.min(...rows.map(row=>time[row])),Math.max(...rows.map(row=>time[row]))],gap=gapDays*24*hour;
   const part=(rows,from,to)=>({train:unitsIn(rows).filter(r=>span(r)[1]+gap<from).flat().sort((a,b)=>a-b),score:unitsIn(rows).filter(r=>span(r)[0]>=from&&span(r)[1]<to).flat().sort((a,b)=>a-b)});
   // The cut is the first moment that is really scored, after any group that straddles the first guess has dropped out.
   const cutAt=(rows,count)=>{const guess=rows.map(row=>time[row]).sort((a,b)=>b-a)[Math.round(count)-1];return Math.min(...unitsIn(rows).filter(r=>span(r)[0]>=guess).flat().map(row=>time[row]));},first=part(all,cutAt(all,wanted),Infinity);
   holdout={train:first.train,test:first.score};const block=first.train.length/5,cuts=[4,3,2,1].map(k=>cutAt(first.train,k*block));
   folds=cuts.map((cut,i)=>{const {train,score}=part(first.train,cut,cuts[i+1]??Infinity);return {train,check:score};});
  }
  const value=plan(method,data,settings,v=>{v.holdout={train:positions(holdout.train),test:positions(holdout.test)};v.folds=folds.map(f=>({train:positions(f.train),check:positions(f.check)}));});
  try{matchSplitPlan(readMLSplitPlan(value),settings,data,projectionFingerprint(data));built[method]++;}
  catch(error){refusedCount++;if(!/list of row positions|no usable training/.test(error.message))assert.fail(`round ${round} ${method} groups to ${biggest}, ${percent}%, gap ${gapDays}: ${error.message}`);}
 }
 for(const [method,count] of Object.entries(built))assert.ok(count>=70,`${method}: ${count} accepted, ${refusedCount} refused`);
});
test('equal class shares are proved in the final test and in every fold',()=>{
 const codes=small.columns.result;
 badSplit('stratified',v=>{const row=v.holdout.test.find(item=>codes[item]==='High'),other=v.folds[0].check.filter(item=>codes[item]==='Low')[0];
  v.holdout.test=positions([...v.holdout.test].filter(item=>item!==row).concat(other).sort((a,b)=>a-b));const swapIn=list=>positions([...list].map(item=>item===other?row:item).sort((a,b)=>a-b));
  v.holdout.train=swapIn(v.holdout.train);v.folds.forEach(f=>{f.train=swapIn(f.train);f.check=swapIn(f.check);});},/final test does not have equal class shares/);
 badSplit('stratified',v=>{const [a,b]=v.folds,high=a.check.find(item=>codes[item]==='High'),low=b.check.find(item=>codes[item]==='Low');
  const trade=(list,out,into)=>positions([...list].filter(item=>item!==out).concat(into).sort((x,y)=>x-y));
  a.check=trade(a.check,high,low);a.train=trade(a.train,low,high);b.check=trade(b.check,low,high);b.train=trade(b.train,high,low);},/folds do not have equal class shares/);
 const one=readMLConfig(config(setups.stratified)),rare=readMLProjection(projection(one,v=>{v.columns[0].codes.fill(1);v.columns[0].codes[small.splits.stratified.folds[0].check[0]]=2;}));
 refused(()=>matchSplitPlan(readMLSplitPlan(plan('stratified',rare,one)),one,rare,projectionFingerprint(rare)),'INVALID',/no training rows|equal class shares/);
 badSplit('random',v=>{const [a,b]=v.folds,rows=b.check.slice(0,5);b.check=b.check.slice(5);b.train=positions([...b.train,...rows].sort((x,y)=>x-y));a.check=positions([...a.check,...rows].sort((x,y)=>x-y));a.train=a.train.filter(row=>!rows.includes(row));},/not about the same size/);
});

const altered=change=>{const copy=structuredClone(capabilities);change(copy);return readMLCapabilities(copy);};
const known={rows:120,blanks:{numeric:true,category:true},encodedColumns:6};
const codesFor=(change,size={},own=manifest)=>checkCapabilities(readMLConfig(config(change)),own,{...known,...size}).problems.map(item=>item.code);
const boosted=(settings={rate:.1,iterations:100})=>step('model','hist-gradient-boosting',settings,{rate:[.05,.2]});
test('a configuration runs only if the runtime has proof for every part of it',()=>{
 assert.deepEqual(codesFor(),[]);
 const cases=[['METHOD_UNKNOWN',v=>{v.pipeline.model.method='catboost';}],['METHOD_UNKNOWN',v=>{v.pipeline.features=[step('extra','ridge',{alpha:1})];}],['METHOD_VERSION',v=>{v.pipeline.model.methodVersion=2;}],
  ['SETTING_INVALID',v=>{v.pipeline.model.settings.alpha=-1;}],['SETTING_INVALID',v=>{v.pipeline.model.settings.extra=1;}],['SETTING_INVALID',v=>{v.pipeline.numeric[0].settings={};}],['SETTING_INVALID',v=>{v.pipeline.category[1].settings.minRows=1.5;}],['SETTING_INVALID',v=>{v.pipeline.model.settings.alpha=[1,2];}],
  ['TUNING_INVALID',v=>{v.pipeline.model.tune.alpha=[.1,1e6];}],['TUNING_INVALID',v=>{v.pipeline.category[1].tune={minRows:[1,5]};}],['MEASURE_UNSUPPORTED',v=>{v.measure='log-loss';}],['ENCODING_NEEDED',v=>{v.pipeline.category.pop();}],
  ['ENCODING_NEEDED',v=>{v.roles.predictors.pop();v.roles.excluded.push('line');}],['TASK_UNSUPPORTED',v=>{setups.stratified(v);v.pipeline.model=step('model','ridge',{alpha:1},{alpha:[1,2]});}]];
 for(const [code,change] of cases)assert.ok(codesFor(change).includes(code),code+' '+change);
 assert.deepEqual(codesFor(v=>{v.pipeline.model=step('model','svr',{c:1},{c:[1,2]});v.pipeline.category[1].settings.dense=true;},{rows:2001}),['TOO_MANY_ROWS']);
 assert.deepEqual(codesFor(()=>{},{rows:10000,encodedColumns:85}),Array(5).fill('TOO_MANY_CELLS'));
 assert.deepEqual(codesFor(()=>{},{},altered(v=>{v.splits=['random'];})),['SPLIT_UNSUPPORTED']);
 assert.deepEqual(codesFor(setups.stratified,{},altered(v=>{const item=v.methods.find(value=>value.id==='logistic');item.probabilities=false;item.sparse.accepts=true;})),['PROBABILITY_UNSUPPORTED']);
 assert.deepEqual(codesFor(v=>{v.roles.weight='extra';},{},altered(v=>{v.methods.find(item=>item.id==='ridge').weights=false;v.measures[0].weights=false;})),['WEIGHT_UNSUPPORTED','WEIGHT_UNSUPPORTED']);
 refused(()=>altered(v=>{v.methods.push(v.methods[0]);}),'INVALID',/listed twice/);
 refused(()=>altered(v=>{v.methods[0].settings.strategy.type='code';}),'INVALID',/unknown type/);
 refused(()=>altered(v=>{delete v.methods[0].evidence;}),'INVALID',/missing evidence/);
 refused(()=>altered(v=>{v.methods.find(item=>item.id==='ridge').settings.alpha.initial=1e9;}),'INVALID',/outside its own limits/);
 for(const denseSetting of ['gone','minRows','constructor'])refused(()=>altered(v=>{v.methods.find(item=>item.id==='one-hot').sparse.denseSetting=denseSetting;}),'INVALID',/dense setting it does not have/);
 refused(()=>altered(v=>{v.methods[0].sparse.denseSetting='strategy';}),'INVALID',/dense setting it does not have/);
});
test('T03: a method that splits at random inside is refused for related rows, whatever box is ticked',()=>{
 const own=altered(v=>{v.methods.find(item=>item.id==='ridge').internalSplit='random';});
 for(const method of ['grouped','grouped-ordered','ordered'])for(const ticked of [false,true]){
  const change=v=>{v.split.rowsAreIndependent=ticked;};
  assert.deepEqual(codesFor(v=>{setups[method](v);change(v);},{},own),['INTERNAL_SPLIT'],method+ticked);
  refused(()=>run(method,{settings:change,manifest:own}).request(),'INVALID',/INTERNAL_SPLIT/);
 }
 assert.deepEqual(codesFor(setups.random,{},own),[]);
});
test('T10: blanks are followed through every step to the model',()=>{
 refused(()=>run('grouped',{settings:v=>{v.pipeline.numeric.shift();}}).request(),'INVALID',/BLANKS_UNSUPPORTED/);
 refused(()=>run('grouped',{settings:v=>{v.pipeline.category.shift();}}).request(),'INVALID',/BLANKS_UNSUPPORTED/);
 const noFill=v=>{v.pipeline.numeric.shift();},one=(size)=>codesFor(noFill,size);
 assert.deepEqual(one(),['BLANKS_UNSUPPORTED']);
 // No blanks in the data, or a model that handles them itself, needs no filling.
 assert.deepEqual(one({blanks:{numeric:false,category:true}}),[]);
 assert.deepEqual(codesFor(v=>{noFill(v);v.pipeline.model=boosted();v.pipeline.category[1].settings.dense=true;}),[]);
 // A blank that is filled too late still reaches the step that cannot take it.
 const strict=altered(v=>{v.methods.find(item=>item.id==='standardize').blanks='refuses';});
 assert.deepEqual(codesFor(()=>{},{},strict),[]);assert.deepEqual(codesFor(v=>{v.pipeline.numeric.reverse();},{},strict),['BLANKS_UNSUPPORTED']);
 // An invalid value counts as a blank once the person allows it.
 const invalid=v=>{for(const item of v.columns)if(item.columnId==='carbon'){item.values[3]=NaN;item.flags[3]=CELL.invalid;}};
 const allowed=run('grouped',{settings:v=>{v.policies.invalidPredictor='treat-as-blank';},data:invalid});assert.ok(allowed.request());
 assert.deepEqual(blanksIn(allowed.data,allowed.settings),{numeric:true,category:true});
 const {settings,data}=run('grouped',{data:v=>{for(const item of v.columns)if(item.columnId==='finish'){item.values.fill(1);item.flags.fill(0);}}});
 assert.deepEqual(blanksIn(data,settings),{numeric:false,category:true});
});
test('T11: a sparse table is followed through every step to the model',()=>{
 const model=dense=>v=>{v.pipeline.model=boosted();v.pipeline.category[1].settings.dense=dense;};
 refused(()=>run('grouped',{settings:model(false)}).request(),'INVALID',/SPARSE_UNSUPPORTED/);
 assert.ok(run('grouped',{settings:model(true)}).request());
 // Without category columns nothing is sparse.
 assert.deepEqual(codesFor(v=>{model(false)(v);v.pipeline.category=[];v.roles.predictors.pop();v.roles.excluded.push('line');}),[]);
 const feature=gives=>altered(v=>{v.methods.push({...structuredClone(v.methods.find(item=>item.id==='standardize')),id:'reduce',lane:'features',sparse:{accepts:true,gives,denseSetting:null}});});
 const reduced=v=>{model(false)(v);v.pipeline.features=[step('reduce','reduce')];};
 assert.deepEqual(codesFor(reduced,{},feature('dense')),[]);assert.deepEqual(codesFor(reduced,{},feature('same')),['SPARSE_UNSUPPORTED']);
});
test('what is not known yet is listed as unknown, never as supported',()=>{
 const settings=readMLConfig(config()),result=checkCapabilities(settings,manifest,{rows:120});
 assert.deepEqual(result.deferred,['blanks-unknown','encoded-size']);
 for(const name of result.deferred)assert.ok(DEFERRED[name]);
 assert.deepEqual(checkCapabilities(settings,manifest,{rows:120,blanks:{numeric:true,category:true}}).deferred,['encoded-size']);
 assert.deepEqual(checkCapabilities(settings,manifest,known).deferred,[]);
 // The size left open is checked when the result comes back.
 assert.match(answered(v=>{v.featuresTotal=9000;}).tracker.refusal,/encoded table was larger/);
});

test('a request changed on the way is refused by the worker',()=>{
 const {request:make,context:makeContext}=run(),request=make(),again=change=>{const copy=structuredClone(request);change(copy);return ()=>readRequest(copy,capabilities);};
 assert.equal(readRequest(structuredClone(request),capabilities).runId,'run-1');
 refused(again(v=>{v.projection.columns[0].values[3]+=1;}),'MISMATCH',/own hashes/);
 refused(again(v=>{v.config.pipeline.model.settings.alpha=2;}),'MISMATCH',/own hashes/);
 for(const change of [v=>{v.runtime.assets=zero;},v=>{v.runtime.id='other';},v=>{v.runtime.version='1.0';}])refused(again(change),'MISMATCH',/another runtime/);
 // T12
 for(const change of [v=>{v.runtime.packages['scikit-learn']='1.7.0';},v=>{delete v.runtime.packages.numpy;},v=>{v.runtime.packages.extra='1.0';}])refused(again(change),'MISMATCH',/package version/);
 refused(again(v=>{v.type='eval';}),'INVALID',/unknown type/);refused(again(v=>{v.type='constructor';}),'INVALID',/unknown type/);
 refused(again(v=>{v.protocol=2;}),'INVALID',/one of/);refused(again(v=>{v.code='import os';}),'INVALID',/unknown field/);refused(again(v=>{v.limits.seconds=1e9;}),'INVALID',/whole number/);
 const loop={type:'cancel'};loop.self=loop;refused(()=>readRequest(loop,capabilities),'INVALID',/nested too deeply/);
 for(const value of [null,undefined,'run',7,[]])refused(()=>readRequest(value,capabilities),'INVALID',/unknown type/);
 const other=readMLConfig(config(v=>{v.pipeline.model.method='catboost';})),{data,split}=run();
 refused(()=>makeRunRequest({epoch:1,runId:'run-1',config:other,projection:data,split,manifest,limits:{seconds:60,resultBytes:1e6}}),'INVALID',/METHOD_UNKNOWN/);
 // Moving the arrays to a worker keeps every value. The context must be built first, and then survives the move.
 const context=makeContext();
 const buffers=transferList(request),moved=structuredClone(request,{transfer:buffers});
 assert.equal(new Set(buffers).size,buffers.length);assert.equal(request.projection.columns[0].values.length,0);
 assert.deepEqual(readRequest(moved,capabilities).hashes,request.hashes);
 const tracker=createRunTracker(moved,context);tracker.accept(event('accepted',{hashes:request.hashes}));assert.ok(tracker.accept(event('completed',{result:result()})));
 refused(()=>makeRunContext({config:request.config,projection:request.projection,split:request.split,manifest}),'STATE',/before the data is moved/);
});
test('data changed after it was checked cannot be used with its old split',()=>{
 for(const change of [data=>{data.columns[0].values[0]+=1;},data=>{const {codes}=data.columns.find(item=>item.columnId==='line');codes[0]=codes[0]%3+1;}]){
  const changed=run();assert.ok(changed.request());
  change(changed.data);refused(()=>changed.request(),'MISMATCH',/other data/);
 }
 const moved=run();moved.split.folds[0].check[0]=moved.split.holdout.test[0];refused(()=>moved.request(),'INVALID',/./);
});
test('T13: rows may be left out only for reasons the configuration allows',()=>{
 const drop=(reason,filter=null)=>v=>{v.sourceRowCount=125;v.excluded=[{reason,count:5}];v.filter=filter;};
 const ask=(settings,reason,filter)=>()=>run('grouped',{settings,data:drop(reason,filter)}).request();
 for(const reason of ['missing-target','invalid-target']){refused(ask(v=>{v.policies.missingTarget='reject';},reason),'MISMATCH',/does not allow rows to be left out/);assert.ok(ask(()=>{},reason)());}
 refused(ask(v=>{v.policies.missingRole='reject';},'missing-group'),'MISMATCH',/missing-group/);assert.ok(ask(()=>{},'missing-group')());
 // A role that is not used cannot be a reason, and neither can a policy that was not chosen.
 for(const reason of ['missing-time','missing-weight','invalid-weight','censored'])refused(ask(()=>{},reason),'MISMATCH',/does not allow/);
 assert.ok(ask(v=>{v.policies.censored='exclude-row';},'censored')());assert.ok(ask(v=>{v.policies.missingTarget='reject';},'filtered',zero)());
});
test('T14: a run cannot ask for more time than the person agreed to',()=>{
 refused(()=>run('grouped',{limits:{seconds:61,resultBytes:1e6}}).request(),'LIMIT',/more than the 60 seconds/);
 refused(()=>run('grouped',{limits:{seconds:3600,resultBytes:1e6}}).request(),'LIMIT',/more than the 60 seconds/);
 assert.ok(run('grouped',{limits:{seconds:59,resultBytes:1e6}}).request());
});
test('T15: sizes are counted in bytes, and refused before anything is copied',()=>{
 const settings=readMLConfig(config()),data=change=>()=>readMLProjection(projection(settings,change)),line=v=>v.columns.find(item=>item.columnId==='line');
 const pad=(count,size,letter)=>Array.from({length:count},(_,i)=>String(i).padEnd(size,letter));
 const fill=(count,size,letter)=>v=>{line(v).levels=[...line(v).levels,...pad(count,size,letter)];v.columns.push({...column('line'),columnId:'more',levels:['Line 1','Line 2','Line 3',...pad(count,size,letter)]});v.columns.push({...column('line'),columnId:'third',levels:['Line 1','Line 2','Line 3',...pad(count,size,letter)]});};
 refused(data(fill(997,500,'x')),'LIMIT',/category values are larger than 1048576 bytes/);
 // The same number of characters passes in plain letters and fails in letters that need two bytes.
 assert.ok(data(fill(997,300,'x'))());refused(data(fill(997,300,'é')),'LIMIT',/category values are larger/);
 refused(data(v=>{v.rowIds=v.rowIds.map(name=>name.padEnd(4000,'é'));v.rowIds.push(...pad(500,4000,'é'));}),'LIMIT',/labels are larger/);
 refused(data(v=>{v.columns=Array.from({length:6},(_,i)=>({columnId:'c'+i,values:new Float64Array(100000)}));}),'LIMIT',/columns are larger than 4194304 bytes/);
 // An oversized request is refused from its lengths alone. Reading its text would throw.
 const trap=v=>{v.columns=Array.from({length:3},(_,i)=>({columnId:'c'+i,type:'category',levels:new Proxy(pad(1000,500,'x'),{get(list,key){if(key==='map')throw Error('copied');return Reflect.get(list,key);}})}));};
 refused(data(trap),'LIMIT',/category values/);
 const request=run().request();refused(()=>readRequest({...request,note:'x'.repeat(9e6)},capabilities),'LIMIT',/request is larger than 8388608 bytes/);
 for(const words of ['plain','é','漢字','😀 a','\ud800'])assert.equal(textBytes(words),new TextEncoder().encode(words).length);
 assert.equal(listBytes(['ab','é',5]),4);assert.ok(textBytes('x'.repeat(1e6),10)<20);
 const sample=result();assert.ok(Math.abs(checkBytes(sample,1e6,'x')-storedBytes(sample))<storedBytes(sample)*.05);
 // The answer may not be larger than the request allowed.
 assert.match(answered(()=>{},{limits:{seconds:60,resultBytes:1024}}).tracker.refusal,/larger than the 1024 bytes requested/);
 const size=storedBytes(readMLResult(result()));
 assert.ok(answered(()=>{},{limits:{seconds:60,resultBytes:size}}).event);assert.equal(answered(()=>{},{limits:{seconds:60,resultBytes:size-1}}).event,null);
});
test('the page accepts events only for the live run, in order, until it ends',()=>{
 const {request:make,context:makeContext}=run(),request=make(),context=makeContext(),hashes=request.hashes;
 const accepted=event('accepted',{hashes}),progress=(stage,done,total=4)=>event('progress',{stage,done,total,warnings:[]}),completed=event('completed',{result:result()});
 const start=()=>{const tracker=createRunTracker(request,context);assert.ok(tracker.accept(accepted));return tracker;};
 refused(()=>createRunTracker(request),'MISMATCH',/another run/);refused(()=>createRunTracker(request,run('random').context()),'MISMATCH',/another run/);
 const early=createRunTracker(request,context);
 assert.equal(early.accept(completed),null);assert.equal(early.accept({...accepted,hashes:{...hashes,split:zero}}),null);assert.equal(early.state,'sent');
 const live=start();
 for(const [stale,why] of [[{...completed,epoch:6},/another run/],[{...completed,runId:'run-0'},/another run/],[accepted,/already accepted/],[event('completed',{result:{}}),/not a ml-result/],[event('unknown'),/unknown type/],[null,/another run/]]){assert.equal(live.accept(stale),null);assert.match(live.refusal,why);}
 assert.ok(live.accept(progress('folds',1)));
 for(const wrong of [progress('folds',1),progress('folds',2,9),progress('loading',4),progress('folds',5)]){assert.equal(live.accept(wrong),null);assert.match(live.refusal,/out of order/);}
 assert.ok(live.accept(progress('final-fit',0)));
 assert.ok(live.accept(completed));assert.equal(live.state,'completed');
 assert.equal(live.accept(completed),null);assert.match(live.refusal,/already ended/);assert.equal(live.stop(),false);
 // Once stopped, even a perfect answer from the old worker is refused.
 const stopped=start();assert.equal(stopped.stop(),true);assert.equal(stopped.accept(completed),null);assert.equal(stopped.state,'cancelled');
 const failure=(rest={})=>event('failed',{code:'OUT_OF_MEMORY',message:'No memory',step:'model',result:null,...rest});
 const failing=start();assert.ok(failing.accept(failure()));assert.equal(failing.state,'failed');
 const unready=createRunTracker(request,context);assert.ok(unready.accept(failure({code:'ASSET_INVALID'})));
 refused(()=>readEvent(failure({code:'OTHER'})),'INVALID',/one of/);
 refused(()=>readEvent(failure({note:'x'.repeat(5e6)})),'LIMIT',/message is larger/);
 // A context keeps its own copy of the data.
 const mine=run(),kept=mine.context();mine.data.columns[0].values.fill(0);mine.split.folds[0].check.fill(0);
 const tracker=createRunTracker(request,kept);tracker.accept(accepted);assert.ok(tracker.accept(completed));
});
test('T04 to T07: a finished run must be exactly what was asked for, part by part',()=>{
 const wrong=[
  // T04
  ['held-back row as a fold prediction',v=>{v.predictions[0].rows[0]=100;v.predictions[0].actual[0]=small.columns.strength[100];},/row that no fold checks/],
  ['wrong number of predictions',v=>{v.predictions[0].total=94;v.predictions[0]=Object.fromEntries(Object.entries(v.predictions[0]).map(([k,x])=>[k,Array.isArray(x)?x.slice(0,94):x]));},/number of predictions/],
  ['other actual values',v=>{v.predictions[0].actual[3]+=1;},/actual values/],
  // T05
  ['one fold',v=>{v.trials.forEach(x=>{x.folds=x.folds.slice(0,1);x.mean.value=x.folds[0].value;});},/number of folds/],
  // T06, one part at a time
  ['measure',v=>{v.measure.id='mae';},/measure or its direction/],['direction',v=>{v.measure.better='higher';v.selected='trial-3';},/measure or its direction/],
  ['runtime version',v=>{v.runtime.version='1.0';},/runtime or a package/],['runtime files',v=>{v.runtime.assets=zero;},/runtime or a package/],['runtime name',v=>{v.runtime.id='other';},/runtime or a package/],['package version',v=>{v.runtime.packages['scikit-learn']='1.7.0';},/runtime or a package/],
  // T07
  ['one combination of three',v=>{v.trials=v.trials.slice(0,1);v.trialsPlanned=1;},/number of combinations/],['a stopped run',v=>{Object.assign(v,{state:'partial',selected:null,modelId:null});v.trials.pop();},/state of the run/],
  ['worksheet',v=>{v.source.datasetId='dataset-2';},/worksheet version/],['worksheet version',v=>{v.source.version=4;},/worksheet version/],['task',v=>{v.task='classification';},/kind of target/],['run',v=>{v.runId='run-0';},/the run$/],
  ['configuration',v=>{v.config=zero;},/data or configuration/],['data',v=>{v.projection=zero;},/data or configuration/],['split',v=>{v.split=zero;},/data or configuration/],
  ['training rows',v=>{v.rows.train=96;},/row counts/],['test rows',v=>{v.rows.test=24;},/row counts/],['left-out rows',v=>{v.rows.leftOut=1;},/row counts/],
  ['feature',v=>{v.features[0].from=['strength'];},/not a predictor/],['repeated combination',v=>{v.trials[1].settings={model:{alpha:.1}};},/tried twice/],
  ['setting out of range',v=>{v.trials[2].settings={model:{alpha:101}};},/outside its range/],['setting not tuned',v=>{v.trials[2].settings={model:{alpha:1,depth:2}};},/tuned settings/],['step not tuned',v=>{v.trials[2].settings={fill:{alpha:1}};},/tuned settings/],['no settings',v=>{v.trials[2].settings={};},/tuned steps/]
 ];
 for(const [name,change,why] of wrong){const {event:found,tracker}=answered(change);assert.equal(found,null,name);assert.match(tracker.refusal,why,name);assert.equal(tracker.state,'running',name);}
 // A shortened list is fine when the total says so.
 assert.ok(answered(v=>{for(const key of ['rows','actual','predicted'])v.predictions[0][key].length=50;}).event);
 // Whole-number settings stay whole.
 const forest=readMLConfig(config(v=>{v.pipeline.model=step('model','random-forest',{trees:100},{trees:[50,60]});v.pipeline.category[1].settings.dense=true;})),{data,split}=run(),plan_=readMLSplitPlan(plan('grouped',data,forest)),context=makeRunContext({config:forest,projection:data,split:plan_,manifest});
 const trees=list=>result(v=>{v.config=context.hashes.config;v.trials.forEach((item,index)=>{item.settings={model:{trees:list[index]}};});}),ask={runId:'run-1',resultBytes:1e6,complete:true};
 assert.ok(context.checkResult(readMLResult(trees([50,55,60])),ask));refused(()=>context.checkResult(readMLResult(trees([50,55.5,60])),ask),'MISMATCH',/outside its range/);
});
test('a stopped or failed run can hand back finished work, and never as a chosen model',()=>{
 const partial=change=>result(v=>{Object.assign(v,{state:'partial',selected:null,modelId:null});v.trials.pop();change?.(v);});
 for(const [type,rest] of [['cancelled',{fitsFinished:8}],['failed',{code:'TIME_LIMIT',message:'Time ran out',step:null}]]){
  const good=started();assert.equal(good.accept(event(type,{...rest,result:partial()})).result.trials.length,2);assert.equal(good.state,type);
  assert.ok(started().accept(event(type,{...rest,result:null})));
  const chosen=started();assert.equal(chosen.accept(event(type,{...rest,result:result()})),null);assert.match(chosen.refusal,/state of the run/);
  const leaky=started();assert.equal(leaky.accept(event(type,{...rest,result:partial(v=>{v.predictions[0].rows[0]=100;})})),null);assert.match(leaky.refusal,/no fold checks/);
 }
 const none=readMLResult(partial(v=>{v.trials=[];v.predictions=[];}));assert.equal(none.trials.length,0);
});
test('class predictions must be real classes',()=>{
 const {settings,data,split}=run('stratified'),context=makeRunContext({config:settings,projection:data,split,manifest}),rows=split.holdout.test,codes=data.columns[0].codes;
 const tested=predicted=>({type:'tested',scores:[{measure:'log-loss',score:{value:.5,reason:null}}],predictions:{from:'final-test',total:rows.length,rows:[...rows],actual:Array.from(rows,row=>codes[row]),predicted}});
 assert.ok(context.checkFinalTest(tested(Array.from(rows,()=>1))));
 for(const code of [0,3,1.5])refused(()=>context.checkFinalTest(tested(Array.from(rows,()=>code))),'MISMATCH',/class that does not exist/);
});

test('a result cannot claim more than was done',()=>{
 const bad=(change,message,code='INVALID')=>refused(()=>readMLResult(result(change)),code,message),final=(rest={})=>({modelId:'model-1',ledgerEntry:zero,reuse:'unused',scores:finalScores(),...rest});
 bad(v=>{v.trials[0].mean.value-=.1;},/does not match its fold scores/);
 bad(v=>{v.trials[0].folds[0]={value:null,reason:'The target was constant'};},/score from every fold/);
 bad(v=>{v.trials[0].folds[0]={value:null,reason:null};},/reason why/);bad(v=>{v.trials[0].folds[0].value=NaN;},/finite/);
 bad(v=>{v.selected='trial-3';},/does not have the best/);bad(v=>{v.selected='trial-9';},/every planned combination/,'STATE');bad(v=>{v.trials.pop();},/every planned combination/,'STATE');
 bad(v=>{v.state='partial';},/stopped early/,'STATE');bad(v=>{v.state='evaluated';},/Only an evaluated/,'STATE');
 bad(v=>{v.finalTest=final();},/Only an evaluated/,'STATE');bad(v=>{v.finalTest=final({reuse:'used'});},/one of/);
 bad(v=>{v.predictions.push(finalPredictions());},/only after the final test/,'STATE');
 bad(v=>{v.predictions[0].predicted.pop();},/line up/);bad(v=>{v.predictions[0].actual.pop();},/line up/);bad(v=>{v.predictions[0].total=3;},/line up/);bad(v=>{v.featuresTotal=1;},/feature count/);bad(v=>{v.features[1].name=v.features[0].name;},/listed twice/);
 bad(v=>{v.finishedAt='2026-13-01T00:00:00.000Z';},/real UTC time/);
 bad(v=>{v.trials[1].id='trial-1';},/do not add up/);bad(v=>{v.trialsPlanned=2;},/do not add up/);bad(v=>{v.trials[2].folds.pop();v.trials[2].mean.value=mean(v.trials[2].folds.map(item=>item.value));},/same folds/);
 bad(v=>{v.predictions.push(v.predictions[0]);},/included twice/);bad(v=>{v.predictions[0].total=96;},/more fold predictions/);
 bad(v=>{Object.assign(v,{state:'evaluated',finalTest:final({modelId:'model-2'})});},/must use the chosen model/,'STATE');
 bad(v=>{const [first]=finalScores();Object.assign(v,{state:'evaluated',finalTest:final({scores:[first,first]})});},/score is listed twice/);
 bad(v=>{v.warnings=Array.from({length:101},()=>({code:'x',message:'y'}));},/more than 100/,'LIMIT');
 bad(v=>{v.warnings=[{code:'x',message:'y'.repeat(LIMITS.resultBytes)}];},/larger than 4194304/,'LIMIT');
 // Escaped characters take more room when stored, so the exact size is checked as well.
 bad(v=>{v.features=Array.from({length:2000},(_,i)=>({name:(i+'\u0001').padEnd(600,'\u0001'),from:['carbon']}));v.featuresTotal=2000;},/too large to store/,'LIMIT');
 const partial=readMLResult(result(v=>{Object.assign(v,{state:'partial',selected:null,modelId:null});v.trials.pop();}));
 assert.equal(partial.trials.length,2);
 const failed=readMLResult(result(v=>{v.trials[2].folds[1]={value:null,reason:'The model did not converge'};v.trials[2].mean={value:null,reason:'One fold failed'};}));
 assert.equal(failed.trials[2].mean.value,null);
 assert.equal(isStale(partial,partial.config),false);assert.equal(isStale(partial,zero),true);
 assert.throws(()=>{partial.trials[0].mean.value=0;},TypeError);
});
test('a stored result stays small: 20 combinations and 10,000 rows fit in one slot',()=>{
 const rows=Array.from({length:8000},(_,row)=>row),value=result(v=>{
  v.trials=Array.from({length:20},(_,i)=>({...structuredClone(v.trials[0]),id:'trial-'+(i+1)}));v.trialsPlanned=20;v.rows={train:8000,test:2000,leftOut:0};
  v.predictions=[{from:'folds',total:8000,rows,actual:rows.map(row=>480+Math.sin(row)*30),predicted:rows.map(row=>480+Math.cos(row)*30)}];});
 assert.equal(readMLResult(value).trials.length,20);
});

const at='2026-12-30T03:01:00.000Z',later='2026-12-30T03:02:00.000Z';
/** A chosen model with its final test open in the ledger, and the worker's answer. */
function finalTest(){
 const {data,split,request,context:make}=run(),{hashes}=request(),context=make(),chosen=readMLResult(result());
 const experiment={source,config:hashes.config,split:hashes.split,testRows:testRowsHash(data,split)};
 const ledger=openFinalTest(emptyLedger(),{at,...experiment,modelId:'model-1',confirmed:'unused'}),entry=ledger.entries[0];
 const ask={epoch:7,runId:'run-2',result:chosen,context,ledger,manifest,limits};
 const answer=(rest={})=>event('tested',{modelId:'model-1',ledgerEntry:entry.hash,scores:finalScores(),predictions:finalPredictions(),...rest},'run-2');
 const begin=(own=limits)=>{const asked=makeFinalTestRequest({...ask,limits:own}),tracker=createRunTracker(asked,context);assert.ok(tracker.accept(event('accepted',{hashes},'run-2')));return tracker;};
 return {hashes,context,chosen,experiment,ledger,entry,ask,answer,begin};
}
test('T08: final test answers must cover only held-back rows, lined up with the real values',()=>{
 const {begin,answer,chosen,ask}=finalTest(),rows=small.splits.grouped.holdout.test,make=change=>{const value=structuredClone(finalPredictions());change(value);return value;};
 const wrong=[
  ['a training row',{predictions:make(v=>{v.rows[0]=0;v.actual[0]=small.columns.strength[0];})},/not held back/],['too few actual values',{predictions:make(v=>{v.actual.pop();})},/line up/],['too many predictions',{predictions:make(v=>{v.predicted.push(1);})},/line up/],
  ['a repeated row',{predictions:make(v=>{v.rows[1]=v.rows[0];})},/repeated/],['other actual values',{predictions:make(v=>{v.actual[0]+=1;})},/actual values/],['another total',{predictions:make(v=>{v.total=26;})},/number of predictions/],['fold predictions',{predictions:make(v=>{v.from='folds';})},/kind of predictions/],
  ['a held-back row left out',{predictions:make(v=>{for(const key of ['rows','actual','predicted'])v[key].pop();})},/without a prediction/],
  ['another entry',{ledgerEntry:zero},/not from this final test/],['another model',{modelId:'model-2'},/not from this final test/],
  ['no main measure',{scores:finalScores().slice(1)},/final test measures/],['an unknown measure',{scores:[...finalScores(),{measure:'accuracy',score:{value:1,reason:null}}]},/final test measures/],['a repeated measure',{scores:[...finalScores(),finalScores()[0]]},/final test measures/]
 ];
 for(const [name,rest,why] of wrong){const tracker=begin();assert.equal(tracker.accept(answer(rest)),null,name);assert.match(tracker.refusal,why,name);}
 const tracker=begin();
 assert.equal(tracker.accept(event('completed',{result:result(v=>{v.runId='run-2';})},'run-2')),null);assert.match(tracker.refusal,/cannot choose a model/);
 assert.equal(tracker.accept(event('cancelled',{fitsFinished:0,result:result(v=>{Object.assign(v,{state:'partial',selected:null,modelId:null});v.trials.pop();})},'run-2')),null);assert.match(tracker.refusal,/no partial result/);
 assert.ok(tracker.accept(answer()));assert.equal(tracker.state,'tested');assert.equal(tracker.accept(answer()),null);
 const small_=begin({seconds:60,resultBytes:1024});assert.equal(small_.accept(answer()),null);assert.match(small_.refusal,/larger than requested/);
 // A run that chooses a model cannot answer with test scores.
 const training=started();assert.equal(training.accept(event('tested',{modelId:'model-1',ledgerEntry:zero,scores:finalScores(),predictions:finalPredictions()})),null);
 // The request itself needs the open test, the chosen model and the same rows.
 refused(()=>makeFinalTestRequest({...ask,ledger:emptyLedger()}),'STATE',/No final test is open/);
 refused(()=>makeFinalTestRequest({...ask,result:{...chosen,modelId:'model-2'}}),'STATE',/No final test is open/);
 refused(()=>makeFinalTestRequest({...ask,context:run('random').context()}),'STATE',/No final test is open/);
 refused(()=>makeFinalTestRequest({...ask,result:{...chosen,projection:zero}}),'MISMATCH',/another run/);
 refused(()=>makeFinalTestRequest({...ask,result:result(v=>{Object.assign(v,{state:'partial',selected:null,modelId:null});v.trials.pop();})}),'STATE',/Only a chosen model/);
 // A chosen result that was never what this run asked for cannot reach the held-back rows.
 const other=result(v=>{v.measure.id='mae';});refused(()=>makeFinalTestRequest({...ask,result:other}),'MISMATCH',/measure/);
 refused(()=>finishResult(other,{ledger:ask.ledger,event:answer(),context:ask.context,finishedAt:later}),'MISMATCH',/measure/);
 assert.equal(rows.length,25);
});
test('T09: a final test counts only through a real, open entry in a valid ledger',()=>{
 const {chosen,context,ledger,entry,answer,experiment}=finalTest(),tested=answer(),finish=(change={})=>()=>finishResult(chosen,{ledger,event:tested,context,finishedAt:later,...change});
 const {result:done,ledger:closed}=finish()();
 assert.equal(done.state,'evaluated');assert.equal(done.revision,2);assert.equal(chosen.state,'selected');assert.equal(done.finalTest.scores[0].score.value,small.finalTest.rmse);assert.equal(done.finalTest.reuse,'unused');
 assert.equal(closed.entries.at(-1).event,'scored');assert.equal(closed.entries.at(-1).result,fingerprint(done));assert.ok(isRecorded(closed,done));
 assert.equal(isRecorded(closed,chosen),false);assert.equal(isRecorded(ledger,done),false);
 // Fabricated: the exact scenario from the audit, and a ledger built around it.
 const fake={...entry,hash:zero};
 refused(finish({ledger:{...ledger,entries:[fake]},event:{...tested,ledgerEntry:zero}}),'INVALID',/has been changed/);
 refused(finish({ledger:fake}),'INVALID',/not a ml-ledger/);refused(finish({ledger:undefined}),'INVALID',/not a ml-ledger/);refused(finish({event:{...tested,ledgerEntry:zero}}),'STATE',/not from the open/);
 // Closed, abandoned, or never opened.
 refused(finish({ledger:closed}),'STATE',/No final test is open/);refused(finish({ledger:closeFinalTest(ledger,{at,result:null})}),'STATE',/No final test is open/);refused(finish({ledger:emptyLedger()}),'STATE',/No final test is open/);
 // Opened for something else, one part at a time.
 for(const change of [{config:zero},{split:zero},{modelId:'model-2'},{source:{datasetId:'dataset-1',version:4}},{source:{datasetId:'dataset-2',version:3}}]){
  const other=openFinalTest(emptyLedger(),{at,...experiment,modelId:'model-1',confirmed:'unused',...change});
  refused(finish({ledger:other,event:{...tested,modelId:other.entries[0].modelId,ledgerEntry:other.entries[0].hash}}),'STATE',/belongs to another model/);
 }
 const rows=openFinalTest(emptyLedger(),{at,...experiment,modelId:'model-1',confirmed:'unused',testRows:zero});refused(finish({ledger:rows,event:{...tested,ledgerEntry:rows.entries[0].hash}}),'STATE',/covers other rows/);
 refused(finish({context:undefined}),'STATE',/covers other rows/);refused(finish({event:{...tested,predictions:{...tested.predictions,from:'folds'}}}),'MISMATCH',/kind of predictions/);
 refused(finish({event:null}),'STATE',/not from the open/);refused(finish({finishedAt:'2026-12-30T03:00:00.000Z'}),'INVALID',/before it was opened/);
 refused(()=>finishResult(done,{ledger,event:tested,context,finishedAt:later}),'STATE',/Only a chosen model/);
 // The same experiment cannot be opened or finished again.
 refused(()=>openFinalTest(closed,{at:later,...experiment,modelId:'model-1',confirmed:'unused'}),'STATE',/already used/);
});
test('held-back rows cannot be reused without the person being told, and the result says so',()=>{
 const {experiment,ledger,hashes}=finalTest(),abandoned=closeFinalTest(ledger,{at,result:null}),again={at:later,...experiment,config:zero,modelId:'model-1'};
 assert.equal(finalTestStatus(emptyLedger(),experiment).status,'unused');
 refused(()=>openFinalTest(emptyLedger(),{at,...experiment,modelId:'model-1'}),'STATE',/Confirm the final test first/);
 refused(()=>openFinalTest(ledger,again),'STATE',/still open/);refused(()=>closeFinalTest(abandoned,{at:later,result:null}),'STATE',/No final test is open/);
 // An interrupted test stays on record, and its rows count as used.
 assert.equal(finalTestStatus(abandoned,experiment).status,'used');assert.deepEqual(abandoned.entries.map(item=>item.event),['opened','abandoned']);
 assert.equal(finalTestStatus(abandoned,again).status,'same-rows');
 for(const confirmed of [undefined,'unused','maybe-seen'])refused(()=>openFinalTest(abandoned,{...again,confirmed}),'STATE',/may have been used before/);
 assert.equal(openFinalTest(abandoned,{...again,confirmed:'same-rows'}).entries.at(-1).reuse,'same-rows');
 assert.equal(finalTestStatus(abandoned,{...again,testRows:zero}).status,'maybe-seen');
 assert.equal(finalTestStatus(abandoned,{...experiment,source:{datasetId:'dataset-2',version:1}}).status,'unused');
 // Row labels survive a worksheet edit, so a new version does not make old rows look new.
 const next=run('grouped',{settings:v=>{v.source.version=4;},data:v=>{v.source.version=4;},split:v=>{v.source.version=4;}});
 assert.equal(testRowsHash(next.data,next.split),experiment.testRows);
 // A chosen result tested on reused rows carries that with it.
 const reused=openFinalTest(closeFinalTest(openFinalTest(emptyLedger(),{at,...experiment,config:zero,modelId:'model-0',confirmed:'unused'}),{at,result:null}),{at,...experiment,modelId:'model-1',confirmed:'same-rows'});
 const {result:marked}=finishResult(readMLResult(result()),{ledger:reused,context:run().context(),finishedAt:later,event:event('tested',{modelId:'model-1',ledgerEntry:reused.entries.at(-1).hash,scores:finalScores(),predictions:finalPredictions()},'run-2')});
 assert.equal(marked.finalTest.reuse,'same-rows');assert.ok(hashes);
});
test('the ledger notices any changed, missing, reordered or impossible entry',()=>{
 const {experiment,ledger}=finalTest(),closed=closeFinalTest(ledger,{at,result:zero});
 const two=closeFinalTest(openFinalTest(closed,{at,...experiment,config:zero,modelId:'model-2',confirmed:'same-rows'}),{at:later,result:zero}),tamper=change=>{const copy=structuredClone(two);change(copy.entries);return ()=>readMLLedger(copy);};
 assert.deepEqual(readMLLedger(JSON.parse(JSON.stringify(two))),two);
 for(const change of [list=>{list[1].result=null;},list=>{list.shift();},list=>{list.splice(1,1);},list=>{list.reverse();},list=>{list[0].at=later;},list=>{list[2].reuse='unused';}])refused(tamper(change),'INVALID',/has been changed/);
 // Entries with correct hashes but an impossible story are refused as well.
 const chain=list=>{let previous=null;const entries=list.map(item=>{const entry={...item,previous};delete entry.hash;previous=fingerprint(entry);return {...entry,hash:previous};});return ()=>readMLLedger({kind:'ml-ledger',schemaVersion:1,entries});};
 const [open,score]=closed.entries;assert.equal(chain([open,score])().entries.length,2);
 for(const list of [[open,{...open,config:zero,reuse:'same-rows'}],[open,score,open]])refused(chain(list),'INVALID',/opened twice/);
 for(const list of [[score],[open,score,score],[open,{...score,modelId:'model-2'}],[open,{...score,testRows:zero}],[open,{...score,split:zero}],[open,{...score,reuse:'same-rows'}],[open,{...score,source:{...source,version:4}}],[open,{...score,source:{...source,datasetId:'x'}}]])refused(chain(list),'INVALID',/without being opened/);
 for(const list of [[{...open,result:zero}],[open,{...score,result:null}],[open,{...score,event:'abandoned'}]])refused(chain(list),'INVALID',/needs its result/);
 for(const list of [[{...open,reuse:'same-rows'}],[open,score,{...open,config:zero,reuse:'unused'}],[open,score,{...open,config:zero,testRows:zero,reuse:'same-rows'}]])refused(chain(list),'INVALID',/hides that its rows were used/);
 refused(chain([{...open,at:later},score]),'INVALID',/not in time order/);
});
test('every part of a combined rule works by itself',()=>{
 // Shared readers
 refused(()=>readMLConfig(config(v=>{v.roles.excluded={};})),'INVALID',/must be a list/);
 refused(()=>readMLConfig(config(v=>{v.pipeline.model.settings={alpha:1,[Symbol('x')]:1};})),'INVALID',/name that is not allowed/);
 refused(()=>checkBytes(['x'.repeat(100),{get later(){throw Error('read too far');}}],10,'It'),'LIMIT',/larger than 10 bytes/);
 // Raw arrays must be the exact type, in memory that nothing else can write to.
 const shared=(Type,from)=>{const array=new Type(new SharedArrayBuffer(from.length*Type.BYTES_PER_ELEMENT));array.set(from);return array;};
 const settings=readMLConfig(config());
 for(const change of [v=>{v.columns[0].values=Float32Array.from(v.columns[0].values);},v=>{v.columns[0].values=Array.from(v.columns[0].values);},v=>{v.columns[0].values=shared(Float64Array,v.columns[0].values);}])refused(()=>readMLProjection(projection(settings,change)),'INVALID',/must be a Float64Array/);
 for(const change of [v=>{v.holdout.train=Int32Array.from(v.holdout.train);},v=>{v.holdout.train=shared(Uint32Array,v.holdout.train);}])badSplit('grouped',change,/list of row positions/);
 // Data and split identity
 refused(()=>matchProjection(readMLProjection(projection(settings,v=>{v.source.datasetId='dataset-2';})),settings),'MISMATCH',/another worksheet version/);
 for(const change of [v=>{v.source.datasetId='dataset-2';},v=>{v.source.version=4;}])badSplit('grouped',change,/other data/,'MISMATCH');
 for(const change of [v=>{v.method='random';},v=>{v.gapDays=1;}])badSplit('grouped',change,/does not follow/,'MISMATCH');
 badSplit('grouped',v=>{v.holdout.train=positions([...v.holdout.train,500]);},/does not exist/);
 const request=structuredClone(run('random').request());request.split.folds[0].check=request.split.folds[0].check.slice(1);refused(()=>readRequest(request,capabilities),'MISMATCH',/own hashes/);
 refused(()=>readRequest({...request,type:['run']},capabilities),'INVALID',/unknown type/);
 // Classes: 51 of them, a rare one with no held-back row, one with no row in a fold, and one that never trains
 const many=readMLConfig(config(setups.stratified));
 refused(()=>matchProjection(readMLProjection(projection(many,v=>{v.columns[0].codes=Uint32Array.from({length:120},(_,row)=>row%51+1);v.columns[0].levels=Array.from({length:51},(_,i)=>'C'+i);})),many),'INVALID',/2 to 50 classes/);
 const rare=(method,rows,message)=>{const own=readMLConfig(config(v=>{setups.stratified(v);v.split.method=method;})),data=readMLProjection(projection(own,v=>{v.columns[0].codes.fill(1);v.columns[0].levels=['Common','Rare'];for(const row of rows)v.columns[0].codes[row]=2;}));
  refused(()=>matchSplitPlan(readMLSplitPlan(plan(method,data,own)),own,data,projectionFingerprint(data)),'INVALID',message);};
 const {folds,holdout}=small.splits.stratified;
 rare('stratified',folds.map(fold=>fold.check[0]),/final test does not have equal/);
 rare('stratified',[holdout.test[0],...folds.slice(0,3).map(fold=>fold.check[0])],/folds do not have equal/);
 rare('random',[small.splits.random.holdout.test[0]],/class with no training rows/);
 // Capabilities
 assert.deepEqual(codesFor(v=>{v.measure='made-up';}),['MEASURE_UNSUPPORTED']);
 assert.deepEqual(codesFor(v=>{v.pipeline.model.settings.depth=1;v.pipeline.model.tune.depth=[1,2];}),['SETTING_INVALID','TUNING_INVALID']);
 assert.deepEqual(codesFor(()=>{},{},altered(v=>{v.methods.find(item=>item.id==='standardize').encodes=true;})),['ENCODING_NEEDED']);
 // Results
 const partial=v=>{Object.assign(v,{state:'partial',selected:null,modelId:null});v.trials.pop();},bad=change=>refused(()=>readMLResult(result(change)),'STATE',/no chosen model|needs every planned/);
 bad(v=>{partial(v);v.selected='trial-1';});bad(v=>{partial(v);v.modelId='model-1';});bad(v=>{v.modelId=null;});
 bad(v=>{const item=v.trials.find(value=>value.id===v.selected);item.folds[0]={value:null,reason:'No score'};item.mean={value:null,reason:'One fold failed'};});
 assert.match(answered(v=>{v.trials[2].settings={model:{alpha:.05}};}).tracker.refusal,/outside its range/);
 // Final tests, one difference at a time
 const {chosen,context,ledger,answer,ask,experiment}=finalTest();
 refused(()=>finishResult(chosen,{ledger,context,finishedAt:later,event:answer({modelId:'model-2'})}),'STATE',/not from the open/);
 for(const change of [{config:zero},{split:zero},{source:{datasetId:'dataset-1',version:4}}])refused(()=>makeFinalTestRequest({...ask,ledger:openFinalTest(emptyLedger(),{at,...experiment,modelId:'model-1',confirmed:'unused',...change})}),'STATE',/No final test is open/);
 refused(()=>createRunTracker({...run().request(),type:'cancel'},context),'MISMATCH',/another run/);
});
test('a model record is only a pointer, and a refit never borrows a test score',()=>{
 const {hashes}=run().request(),value=(change=()=>{})=>{const item={kind:'ml-model',schemaVersion:1,modelId:'model-1',epoch:7,task:'regression',purpose:'selected',trainedOn:{source,config:hashes.config,projection:hashes.projection,split:hashes.split,rows:95},
  testedBy:null,methodTestedBy:null,runtime:capabilities.runtime,columns:config().roles.predictors,can:{score:true,explain:true}};change(item);return item;};
 const model=readMLModel(value());assert.ok(isLive(model,7));assert.equal(isLive(model,8),false);
 refused(()=>readMLModel(value(v=>{v.purpose='all-rows';v.trainedOn.split=null;v.testedBy='result-1';})),'STATE',/cannot claim a test score/);
 refused(()=>readMLModel(value(v=>{v.trainedOn.split=null;})),'STATE',/cannot claim/);
 assert.ok(readMLModel(value(v=>{Object.assign(v,{purpose:'all-rows',modelId:'model-2',methodTestedBy:'result-1'});v.trainedOn.split=null;})));
 refused(()=>readMLModel(value(v=>{v.pickle='gASV';})),'INVALID',/unknown field/);
 assert.ok(matchScoringColumns(model,config().roles.predictors));
 refused(()=>matchScoringColumns(model,config().roles.predictors.slice(1)),'MISMATCH',/does not have the columns/);
 refused(()=>matchScoringColumns(model,config().roles.predictors.slice(0,-1)),'MISMATCH',/does not have the columns/);
 refused(()=>matchScoringColumns(model,config().roles.predictors.toReversed()),'MISMATCH',/does not have the columns/);
});
test('the contracts stay switched off: nothing else in PyPlot uses them, and they reach only shared basics',async()=>{
 const core=new URL('pyplot/',root),files=(await readdir(core,{recursive:true})).filter(file=>/\.(?:mjs|js|html)$/.test(file)),inside='core/ml/contracts/';
 const own=files.filter(file=>file.startsWith(inside));assert.equal(own.length,11);
 for(const file of files.filter(item=>!item.startsWith('core/ml/')))assert.doesNotMatch(await readFile(new URL(file,core),'utf8'),/ml\/contracts/,file);
 for(const file of own){
  const code=await readFile(new URL(file,core),'utf8');
  for(const [,target] of code.matchAll(/from '([^']+)'/g))assert.match(target,/^\.\/[a-z-]+\.mjs$|^\.\.\/\.\.\/(?:data-error|sha256)\.mjs$/,file);
  assert.doesNotMatch(code,/\beval\b|new Function|import\(|fetch\(|document\.|localStorage|new Worker/,file);
 }
});
