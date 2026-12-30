import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import test from 'node:test';
import {canonical,contract,dictionary,fingerprint,flag} from '../pyplot/core/ml/contracts/base.mjs';
import {capabilityProblems,readMLCapabilities} from '../pyplot/core/ml/contracts/capabilities.mjs';
import {configHash,readMLConfig,readMLLayout,SPLIT_METHODS} from '../pyplot/core/ml/contracts/config.mjs';
import {closeFinalTest,emptyLedger,finalTestStatus,openFinalTest,readMLLedger,testRowsHash} from '../pyplot/core/ml/contracts/ledger.mjs';
import {LIMIT_BASIS,LIMITS} from '../pyplot/core/ml/contracts/limits.mjs';
import {createRunTracker,makeRunRequest,readEvent,readRequest,transferList} from '../pyplot/core/ml/contracts/messages.mjs';
import {isLive,matchScoringColumns,readMLModel} from '../pyplot/core/ml/contracts/model.mjs';
import {CELL,matchProjection,projectionFingerprint,readMLProjection} from '../pyplot/core/ml/contracts/projection.mjs';
import {finishResult,isStale,readMLResult} from '../pyplot/core/ml/contracts/result.mjs';
import {matchSplitPlan,readMLSplitPlan,splitFingerprint} from '../pyplot/core/ml/contracts/split-plan.mjs';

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
  policies:{missingTarget:'exclude',censored:'reject'},split:{method:'grouped',testPercent:20,folds:4,seed:1,gapDays:0,rowsAreIndependent:false},
  pipeline:{numeric:[step('fill','fill-number',{strategy:'median'}),step('scale','standardize')],category:[step('label','fill-category',{label:'Missing'}),step('encode','one-hot',{minRows:1})],features:[],
   model:step('model','ridge',{alpha:1},{alpha:[.1,100]}),targetTransform:null},
  measure:'rmse',search:{mode:'grid',candidates:3},budget:{seconds:60}};
 change(value);return value;
}
const setups={
 grouped:()=>{},
 'grouped-ordered':value=>{value.split.method='grouped-ordered';value.split.gapDays=1;value.roles.time='time';value.roles.excluded=['result'];},
 ordered:value=>{value.split.method='ordered';value.roles.time='time';value.roles.group=null;value.roles.excluded=['result','heat'];},
 random:value=>{value.split.method='random';value.split.rowsAreIndependent=true;value.roles.group=null;value.roles.excluded=['result','time','heat'];},
 stratified:value=>{Object.assign(value,{task:'classification',measure:'log-loss'});value.split.method='stratified';value.split.rowsAreIndependent=true;Object.assign(value.roles,{target:'result',group:null,excluded:['strength','time','heat']});value.pipeline.model=step('model','logistic',{c:1},{c:[.1,10]});}
};
const names=value=>[...new Set(value.filter(item=>item!==null))].sort();
function column(columnId){
 const values=small.columns[columnId];
 if(['heat','line','result'].includes(columnId)){const levels=names(values);return {columnId,type:'category',codes:Uint32Array.from(values,item=>levels.indexOf(item)+1),levels};}
 return {columnId,type:columnId==='time'?'time':'number',values:Float64Array.from(values,item=>item??NaN),flags:Uint8Array.from(values,item=>item===null?CELL.missing:CELL.value)};
}
function projection(settings,change=()=>{}){
 const {roles}=settings,used=[roles.target,...roles.predictors.map(item=>item.columnId),roles.group,roles.time,roles.weight].filter(Boolean),rowCount=small.columns.heat.length;
 const value={kind:'ml-projection',schemaVersion:1,source:{...source},rowCount,sourceRowCount:rowCount,rowIds:Array.from({length:rowCount},(_,row)=>'rows:'+row),filter:null,excluded:[],columns:used.map(column)};
 change(value);return value;
}
const positions=list=>Uint32Array.from(list);
function plan(method,data,settings,change=()=>{}){
 // The time order split without groups reuses the grouped one, which is stricter.
 const split=small.splits[method==='ordered'?'grouped-ordered':method];
 const value={kind:'ml-split-plan',schemaVersion:1,source:{...source},projection:projectionFingerprint(data),method,seed:settings.split.seed,gapDays:settings.split.gapDays,
  holdout:{train:positions(split.holdout.train),test:positions(split.holdout.test)},folds:split.folds.map(fold=>({train:positions(fold.train),check:positions(fold.check)}))};
 change(value);return value;
}
function run(method='grouped'){
 const settings=readMLConfig(config(setups[method])),data=readMLProjection(projection(settings)),split=readMLSplitPlan(plan(method,data,settings));
 return {settings,data,split,request:()=>makeRunRequest({epoch:7,runId:'run-1',config:settings,projection:data,split,manifest,limits:{seconds:60,resultBytes:1e6}})};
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
const finalScores=()=>['rmse','mae','r2'].map(measure=>({measure,score:{value:small.finalTest[measure],reason:null}}));
function finalPredictions(){const rows=small.splits.grouped.holdout.test;return {from:'final-test',total:rows.length,rows,actual:rows.map(row=>small.columns.strength[row]),predicted:small.finalTest.predicted};}

test('real scikit-learn output passes the whole chain, for every way of splitting',()=>{
 for(const method of Object.keys(SPLIT_METHODS)){
  const request=run(method).request();
  assert.equal(request.type,'run');
  assert.deepEqual(readRequest(structuredClone(request),capabilities).hashes,request.hashes,method);
  const tracker=createRunTracker(request);
  assert.ok(tracker.accept({protocol:1,type:'accepted',epoch:7,runId:'run-1',hashes:request.hashes}));
 }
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
 const map={'impute-number':['fill-number',item=>({strategy:item.strategy})],'scale-standard':['standardize',()=>({})],'impute-category':['fill-category',()=>({label:'Missing'})],'one-hot':['one-hot',item=>({minRows:item.minFrequency})],ridge:['ridge',item=>({alpha:item.alpha})]};
 const convert=item=>step(item.id,map[item.type][0],map[item.type][1](item.settings)),by=role=>Object.keys(recipe.roles).filter(id=>recipe.roles[id]===role);
 const value=readMLConfig(config(item=>{
  item.roles={target:by('target')[0],predictors:by('predictor').map(columnId=>({columnId,as:['line','grade'].includes(columnId)?'category':'numeric'})),group:by('group')[0],time:null,weight:null,identifiers:by('identifier'),excluded:by('exclude')};
  item.split={method:recipe.split.method,testPercent:recipe.split.testPercent,folds:recipe.split.folds,seed:recipe.split.seed,gapDays:recipe.split.gap,rowsAreIndependent:false};
  for(const lane of ['numeric','category','features'])item.pipeline[lane]=recipe.lanes[lane].map(convert);
  item.pipeline.model=convert(recipe.lanes.model[0]);item.measure=recipe.score;item.search={mode:'fixed',candidates:1};
 }));
 assert.deepEqual(capabilityProblems(value,manifest,{rows:1200}),[]);
});

test('the configuration hash changes only when the answer could',()=>{
 const base=configHash(readMLConfig(config())),with_=change=>configHash(readMLConfig(config(change)));
 const neutral=[v=>{v.analysisId='other';},v=>{v.revision=9;},v=>{v.pipeline.model.id='renamed';},v=>{v.budget.seconds=5;},v=>{v.roles.excluded=['time'];v.roles.identifiers=['result'];}];
 const changing=[v=>{v.source.version=4;},v=>{v.split.seed=2;},v=>{v.split.folds=5;},v=>{v.measure='mae';},v=>{v.pipeline.model.settings.alpha=2;},v=>{v.pipeline.model.tune.alpha=[.1,50];},
  v=>{v.pipeline.numeric.reverse();},v=>{v.roles.predictors.reverse();},v=>{v.policies.censored='use-limit';},v=>{v.pipeline.model.methodVersion=2;},v=>{v.search.candidates=4;}];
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
  [v=>{v.split.method='random';},/rows are independent/],[v=>{v.split.method='stratified';v.split.rowsAreIndependent=true;},/class target/],[v=>{v.split.gapDays=1;},/time order/],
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
 bad(v=>{v.columns.find(item=>item.columnId==='line').codes[0]=9;},/outside its list/);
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
 match(()=>{},v=>{v.columns.find(item=>item.columnId==='heat').codes[0]=0;},/usable group/,'INVALID');
 match(()=>{},v=>{v.columns.find(item=>item.columnId==='finish').flags[0]=CELL.below;},/detection limit/,'INVALID');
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
 const changes=[v=>{v.columns[0].values[5]+=1e-9;},v=>{v.rowIds.reverse();},v=>{v.columns.reverse();},v=>{v.source.version=4;},v=>{const c=v.columns.find(item=>item.columnId==='line');c.levels=['A','B','C'];},v=>{v.columns.find(item=>item.columnId==='line').codes[0]=0;}];
 assert.equal(new Set([base,...changes.map(make)]).size,changes.length+1);
 assert.notEqual(fingerprint({},[new Uint8Array([1]),new Uint8Array([2])]),fingerprint({},[new Uint8Array([1,2])]));
});

test('a split that leaks, overlaps or skips rows is refused',()=>{
 const check=(method,change,message,code='INVALID')=>{
  const {settings,data}=run(method);refused(()=>matchSplitPlan(readMLSplitPlan(plan(method,data,settings,change)),settings,data,projectionFingerprint(data)),code,message);
 };
 const move=(from,to,row)=>[from.filter(item=>item!==row),Uint32Array.from([...to,row]).sort()];
 check('grouped',v=>{[v.holdout.train,v.holdout.test]=move(v.holdout.train,v.holdout.test,0);},/same group in training and scoring/);
 check('grouped',v=>{const f=v.folds[0];[f.train,f.check]=move(f.train,f.check,f.train[0]);},/same group in training and scoring/);
 check('grouped',v=>{v.holdout.test=positions([0,...v.holdout.test]);},/both training and scoring/);
 check('grouped',v=>{v.folds[0].check=positions([...v.folds[0].check,v.holdout.test[0]]);},/held-back row/);
 check('grouped',v=>{v.holdout.test=v.holdout.test.slice(5);},/leaves rows out/);
 check('grouped',v=>{v.holdout.test=positions([...v.holdout.test.slice(0,-1),500]);},/does not exist/);
 check('grouped',v=>{v.folds[1]=v.folds[0];},/more than one fold/);
 check('grouped',v=>{v.folds[0].train=v.folds[0].train.slice(1);},/leaves rows out/);
 check('grouped',v=>{v.holdout.train=positions([1,1]);},/rising order/);check('grouped',v=>{v.holdout.train=positions([]);},/list of row positions/);check('grouped',v=>{v.holdout.train=[1,2];},/list of row positions/);
 check('grouped',v=>{v.holdout.train=Uint32Array.from({length:10001},(_,row)=>row);},/too many rows/,'LIMIT');
 // Every fold is complete here, but one row only ever trains.
 check('random',v=>{const f=v.folds[0],row=f.check[0];[f.check,f.train]=move(f.check,f.train,row);},/never checked/);
 check('grouped',v=>{v.seed=2;},/does not follow/,'MISMATCH');check('grouped',v=>{v.folds.pop();},/does not follow/,'MISMATCH');check('grouped',v=>{v.projection=zero;},/other data/,'MISMATCH');
 check('grouped-ordered',v=>{const f=v.folds[0];[f.train,f.check]=[f.check,f.train];},/not earlier/);
 check('ordered',v=>{[v.holdout.train,v.holdout.test]=[v.holdout.test,v.holdout.train];},/not earlier/);
 // The heats are two days apart, less four hours, so a two-day gap cannot be kept.
 const settings=readMLConfig(config(v=>{setups['grouped-ordered'](v);v.split.gapDays=2;})),data=readMLProjection(projection(settings));
 refused(()=>matchSplitPlan(readMLSplitPlan(plan('grouped-ordered',data,settings)),settings,data,projectionFingerprint(data)),'INVALID',/not earlier/);
 check('stratified',v=>{const codes=small.columns.result,[a,b]=v.folds,row=a.check.find(item=>codes[item]==='High'),other=a.check.find(item=>codes[item]==='High'&&item!==row);
  for(const item of [row,other]){a.check=a.check.filter(value=>value!==item);a.train=Uint32Array.from([...a.train,item]).sort();b.check=Uint32Array.from([...b.check,item]).sort();b.train=b.train.filter(value=>value!==item);}},/equal class shares/);
 const one=readMLConfig(config(setups.stratified)),rare=readMLProjection(projection(one,v=>{v.columns[0].codes.fill(1);v.columns[0].codes[small.splits.stratified.folds[0].check[0]]=2;}));
 refused(()=>matchSplitPlan(readMLSplitPlan(plan('stratified',rare,one)),one,rare,projectionFingerprint(rare)),'INVALID',/no training rows/);
});

test('a configuration runs only if the runtime has proof for every part of it',()=>{
 const codes=(change,size={rows:120})=>capabilityProblems(readMLConfig(config(change)),manifest,size).map(item=>item.code);
 assert.deepEqual(codes(),[]);
 const cases=[['METHOD_UNKNOWN',v=>{v.pipeline.model.method='catboost';}],['METHOD_UNKNOWN',v=>{v.pipeline.features=[step('extra','ridge',{alpha:1})];}],['METHOD_VERSION',v=>{v.pipeline.model.methodVersion=2;}],
  ['SETTING_INVALID',v=>{v.pipeline.model.settings.alpha=-1;}],['SETTING_INVALID',v=>{v.pipeline.model.settings.extra=1;}],['SETTING_INVALID',v=>{v.pipeline.numeric[0].settings={};}],['SETTING_INVALID',v=>{v.pipeline.category[1].settings.minRows=1.5;}],
  ['TUNING_INVALID',v=>{v.pipeline.model.tune.alpha=[.1,1e6];}],['TUNING_INVALID',v=>{v.pipeline.category[1].tune={minRows:[1,5]};}],['MEASURE_UNSUPPORTED',v=>{v.measure='log-loss';}],['ENCODING_NEEDED',v=>{v.pipeline.category.pop();}],
  ['TASK_UNSUPPORTED',v=>{setups.stratified(v);v.pipeline.model=step('model','ridge',{alpha:1},{alpha:[1,2]});}]];
 for(const [code,change] of cases)assert.ok(codes(change).includes(code),code+' '+change);
 assert.deepEqual(codes(v=>{v.pipeline.model=step('model','svr',{c:1},{c:[1,2]});},{rows:2001}),['TOO_MANY_ROWS']);
 assert.deepEqual(codes(()=>{},{rows:10000,encodedColumns:85}),Array(5).fill('TOO_MANY_CELLS'));
 const altered=change=>{const copy=structuredClone(capabilities);change(copy);return readMLCapabilities(copy);};
 const only=(change,setup)=>capabilityProblems(readMLConfig(config(setup)),altered(change),{rows:120}).map(item=>item.code);
 assert.deepEqual(only(v=>{v.splits=['random'];}),['SPLIT_UNSUPPORTED']);
 assert.deepEqual(only(v=>{v.methods.find(item=>item.id==='ridge').internalSplit='random';}),['INTERNAL_SPLIT']);
 assert.deepEqual(only(v=>{v.methods.find(item=>item.id==='logistic').probabilities=false;},setups.stratified),['PROBABILITY_UNSUPPORTED']);
 assert.deepEqual(only(v=>{v.methods.find(item=>item.id==='ridge').weights=false;v.measures[0].weights=false;},v=>{v.roles.weight='extra';}),['WEIGHT_UNSUPPORTED','WEIGHT_UNSUPPORTED']);
 refused(()=>altered(v=>{v.methods.push(v.methods[0]);}),'INVALID',/listed twice/);
 refused(()=>altered(v=>{v.methods[0].settings.strategy.type='code';}),'INVALID',/unknown type/);
 refused(()=>altered(v=>{delete v.methods[0].evidence;}),'INVALID',/missing evidence/);
 refused(()=>altered(v=>{v.methods.find(item=>item.id==='ridge').settings.alpha.initial=1e9;}),'INVALID',/outside its own limits/);
});

test('a request changed on the way is refused by the worker',()=>{
 const request=run().request(),again=change=>{const copy=structuredClone(request);change(copy);return ()=>readRequest(copy,capabilities);};
 assert.equal(readRequest(structuredClone(request),capabilities).runId,'run-1');
 refused(again(v=>{v.projection.columns[0].values[3]+=1;}),'MISMATCH',/own hashes/);
 refused(again(v=>{v.config.pipeline.model.settings.alpha=2;}),'MISMATCH',/own hashes/);
 refused(again(v=>{v.runtime.assets=zero;}),'MISMATCH',/another runtime/);
 refused(again(v=>{v.type='eval';}),'INVALID',/unknown type/);refused(again(v=>{v.type='constructor';}),'INVALID',/unknown type/);
 refused(again(v=>{v.protocol=2;}),'INVALID',/one of/);refused(again(v=>{v.code='import os';}),'INVALID',/unknown field/);refused(again(v=>{v.limits.seconds=1e9;}),'INVALID',/whole number/);
 for(const value of [null,undefined,'run',7,[]])refused(()=>readRequest(value,capabilities),'INVALID',/unknown type/);
 const other=readMLConfig(config(v=>{v.pipeline.model.method='catboost';})),{data,split}=run();
 refused(()=>makeRunRequest({epoch:1,runId:'run-1',config:other,projection:data,split,manifest,limits:{seconds:60,resultBytes:1e6}}),'INVALID',/METHOD_UNKNOWN/);
 // Moving the arrays to a worker keeps every value.
 const buffers=transferList(request),moved=structuredClone(request,{transfer:buffers});
 assert.equal(new Set(buffers).size,buffers.length);assert.equal(request.projection.columns[0].values.length,0);
 assert.deepEqual(readRequest(moved,capabilities).hashes,request.hashes);
});
test('the page accepts events only for the live run, in order, until it ends',()=>{
 const request=run().request(),event=(type,rest={})=>({protocol:1,epoch:7,runId:'run-1',type,...rest});
 const accepted=event('accepted',{hashes:request.hashes}),progress=(stage,done,total=4)=>event('progress',{stage,done,total,warnings:[]}),completed=event('completed',{result:result()});
 const start=()=>{const tracker=createRunTracker(request);assert.ok(tracker.accept(accepted));return tracker;};
 const early=createRunTracker(request);
 assert.equal(early.accept(completed),null);assert.equal(early.accept({...accepted,hashes:{...request.hashes,split:zero}}),null);assert.equal(early.state,'sent');
 const live=start();
 for(const stale of [{...completed,epoch:6},{...completed,runId:'run-0'},accepted,event('completed',{result:{}}),event('unknown'),null])assert.equal(live.accept(stale),null);
 assert.ok(live.accept(progress('folds',1)));
 for(const wrong of [progress('folds',1),progress('folds',2,9),progress('loading',4),progress('folds',5)])assert.equal(live.accept(wrong),null);
 assert.ok(live.accept(progress('final-fit',0)));
 assert.equal(live.accept(event('completed',{result:result(v=>{v.config=zero;})})),null);
 assert.equal(live.accept(event('completed',{result:result(v=>{v.runId='run-0';})})),null);
 assert.ok(live.accept(completed));assert.equal(live.state,'completed');
 assert.equal(live.accept(completed),null);assert.equal(live.stop(),false);
 // Once stopped, even a perfect answer from the old worker is refused.
 const stopped=start();assert.equal(stopped.stop(),true);assert.equal(stopped.accept(completed),null);assert.equal(stopped.state,'cancelled');
 const failing=start();assert.ok(failing.accept(event('failed',{code:'OUT_OF_MEMORY',message:'No memory',step:'model'})));assert.equal(failing.state,'failed');
 refused(()=>readEvent(event('failed',{code:'OTHER',message:'x',step:null})),'INVALID',/one of/);
});

test('a result cannot claim more than was done',()=>{
 const bad=(change,message,code='INVALID')=>refused(()=>readMLResult(result(change)),code,message);
 bad(v=>{v.trials[0].mean.value-=.1;},/does not match its fold scores/);
 bad(v=>{v.trials[0].folds[0]={value:null,reason:'The target was constant'};},/score from every fold/);
 bad(v=>{v.trials[0].folds[0]={value:null,reason:null};},/reason why/);bad(v=>{v.trials[0].folds[0].value=NaN;},/finite/);
 bad(v=>{v.selected='trial-3';},/does not have the best/);bad(v=>{v.selected='trial-9';},/every planned combination/,'STATE');bad(v=>{v.trials.pop();},/every planned combination/,'STATE');
 bad(v=>{v.state='partial';},/stopped early/,'STATE');bad(v=>{v.state='evaluated';},/Only an evaluated/,'STATE');
 bad(v=>{v.finalTest={modelId:'model-1',ledgerEntry:zero,scores:finalScores()};},/Only an evaluated/,'STATE');
 bad(v=>{v.predictions.push(finalPredictions());},/only after the final test/,'STATE');
 bad(v=>{v.predictions[0].predicted.pop();},/line up/);bad(v=>{v.featuresTotal=1;},/feature count/);
 bad(v=>{v.finishedAt='2026-13-01T00:00:00.000Z';},/real UTC time/);
 bad(v=>{v.trials[1].id='trial-1';},/do not add up/);bad(v=>{v.trialsPlanned=2;},/do not add up/);bad(v=>{v.trials[2].folds.pop();v.trials[2].mean.value=mean(v.trials[2].folds.map(item=>item.value));},/same folds/);
 bad(v=>{v.predictions.push(v.predictions[0]);},/included twice/);bad(v=>{v.predictions[0].total=96;},/more fold predictions/);
 bad(v=>{Object.assign(v,{state:'evaluated',finalTest:{modelId:'model-2',ledgerEntry:zero,scores:finalScores()}});},/must use the chosen model/,'STATE');
 bad(v=>{v.warnings=Array.from({length:101},()=>({code:'x',message:'y'}));},/more than 100/,'LIMIT');
 bad(v=>{v.warnings=[{code:'x',message:'y'.repeat(LIMITS.resultBytes)}];},/too large/,'LIMIT');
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

test('the final test is used once, recorded before it is scored, and never overwritten',()=>{
 const {data,split,request}=run(),{hashes}=request(),chosen=readMLResult(result()),at='2026-12-30T03:01:00.000Z';
 const experiment={source,config:hashes.config,split:hashes.split,testRows:testRowsHash(data,split)};
 const empty=emptyLedger();assert.equal(finalTestStatus(empty,experiment).status,'unused');
 const opened=openFinalTest(empty,{at,...experiment,modelId:'model-1'}),entry=opened.entries[0];
 assert.equal(empty.entries.length,0);assert.equal(finalTestStatus(opened,experiment).status,'used');
 refused(()=>openFinalTest(opened,{at,...experiment,modelId:'model-1'}),'STATE',/already used/);
 refused(()=>openFinalTest(opened,{at,...experiment,config:zero,modelId:'model-2'}),'STATE',/still open/);
 // The worker scores only the recorded opening.
 const ask={protocol:1,type:'final-test',epoch:7,runId:'run-2',hashes,modelId:'model-1',ledgerEntry:entry.hash},tracker=createRunTracker(readRequest(ask,capabilities));
 const answer=rest=>({protocol:1,type:'tested',epoch:7,runId:'run-2',modelId:'model-1',ledgerEntry:entry.hash,scores:finalScores(),predictions:finalPredictions(),...rest});
 assert.ok(tracker.accept({protocol:1,type:'accepted',epoch:7,runId:'run-2',hashes}));
 assert.equal(tracker.accept(answer({ledgerEntry:zero})),null);assert.equal(tracker.accept(answer({modelId:'model-2'})),null);
 assert.equal(tracker.accept({protocol:1,type:'completed',epoch:7,runId:'run-2',result:result()}),null);
 const event=tracker.accept(answer());assert.equal(tracker.state,'tested');
 const done=finishResult(chosen,{opened:entry,scores:event.scores,predictions:event.predictions,finishedAt:at});
 assert.equal(done.state,'evaluated');assert.equal(done.revision,2);assert.equal(chosen.state,'selected');assert.equal(done.finalTest.scores[0].score.value,small.finalTest.rmse);
 refused(()=>finishResult(done,{opened:entry,scores:finalScores(),finishedAt:at}),'STATE',/Only a chosen model/);
 refused(()=>finishResult(chosen,{opened:{...entry,modelId:'model-2'},scores:finalScores(),finishedAt:at}),'STATE',/not opened for this model/);
 refused(()=>finishResult(chosen,{scores:finalScores(),finishedAt:at}),'STATE',/not opened/);
 const closed=closeFinalTest(opened,{at,result:fingerprint(done)});
 refused(()=>closeFinalTest(closed,{at,result:null}),'STATE',/No final test is open/);
 refused(()=>openFinalTest(closed,{at,...experiment,modelId:'model-1'}),'STATE',/already used/);
 assert.equal(finalTestStatus(closed,{...experiment,config:zero}).status,'same-rows');
 assert.equal(finalTestStatus(closed,{...experiment,config:zero,testRows:zero}).status,'maybe-seen');
 assert.equal(finalTestStatus(closed,{...experiment,source:{datasetId:'dataset-1',version:4},config:zero}).status,'same-rows');
 assert.equal(finalTestStatus(closed,{...experiment,source:{datasetId:'dataset-2',version:1}}).status,'unused');
 // A run that fails after opening still counts.
 const abandoned=closeFinalTest(opened,{at,result:null});assert.equal(finalTestStatus(abandoned,experiment).status,'used');
 // Changing, removing or reordering an entry breaks the chain.
 const two=closeFinalTest(openFinalTest(closed,{at,...experiment,config:zero,modelId:'model-2'}),{at,result:zero}),tamper=change=>{const copy=structuredClone(two);change(copy.entries);return ()=>readMLLedger(copy);};
 assert.deepEqual(readMLLedger(JSON.parse(JSON.stringify(two))),two);
 // Entries with correct hashes but an impossible order are refused as well.
 const chain=list=>{let previous=null;const entries=list.map(item=>{const entry={...item,previous};delete entry.hash;previous=fingerprint(entry);return {...entry,hash:previous};});return ()=>readMLLedger({kind:'ml-ledger',schemaVersion:1,entries});};
 const [open,score]=closed.entries;assert.equal(chain([open,score])().entries.length,2);
 for(const list of [[open,{...open,config:zero}],[open,score,open]])refused(chain(list),'INVALID',/opened twice/);
 for(const list of [[score],[open,score,score],[open,{...score,modelId:'model-2'}],[open,{...score,testRows:zero}],[open,{...score,split:zero}]])refused(chain(list),'INVALID',/without being opened/);
 for(const list of [[{...open,result:zero}],[open,{...score,result:null}],[open,{...score,event:'abandoned'}]])refused(chain(list),'INVALID',/needs its result/);
 for(const change of [list=>{list[1].result=zero;},list=>{list.shift();},list=>{list.splice(1,1);},list=>{list.reverse();},list=>{list[0].at='2026-12-30T03:02:00.000Z';}])refused(tamper(change),'INVALID',/has been changed/);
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
 refused(()=>matchScoringColumns(model,config().roles.predictors.toReversed()),'MISMATCH',/does not have the columns/);
});
test('the contracts stay switched off: nothing else in PyPlot uses them, and they reach only shared basics',async()=>{
 const core=new URL('pyplot/',root),files=(await readdir(core,{recursive:true})).filter(file=>/\.(?:mjs|js|html)$/.test(file)),inside='core/ml/contracts/';
 const own=files.filter(file=>file.startsWith(inside));assert.equal(own.length,10);
 for(const file of files.filter(item=>!item.startsWith('core/ml/')))assert.doesNotMatch(await readFile(new URL(file,core),'utf8'),/ml\/contracts/,file);
 for(const file of own){
  const code=await readFile(new URL(file,core),'utf8');
  for(const [,target] of code.matchAll(/from '([^']+)'/g))assert.match(target,/^\.\/[a-z-]+\.mjs$|^\.\.\/\.\.\/(?:data-error|sha256)\.mjs$/,file);
  assert.doesNotMatch(code,/\beval\b|new Function|import\(|fetch\(|document\.|localStorage|new Worker/,file);
 }
});
