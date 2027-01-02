// Part 2 of the base regression engine (ML08) without a browser: the splits, the changed target, and how far a final test score could be off. The
// numbers are checked in Chromium and WebKit by scripts/pyplot-ml-regression-engine-browser.mjs: evaluation, later and refusals.
const assert=require('node:assert/strict'),{readFile}=require('node:fs/promises'),{test}=require('node:test'),{join}=require('node:path');
const ROOT=join(__dirname,'..'),ENGINE='pyplot/core/ml/slices/regression-base/engine/',FIXTURE='tests/fixtures/pyplot-reference/ml/regression-base/',load=path=>import('../'+path),json=async path=>JSON.parse(await readFile(join(ROOT,path),'utf8'));
async function all(){
 const parts=await Promise.all([ENGINE+'engine.mjs',ENGINE+'methods.mjs',ENGINE+'uncertainty.mjs',FIXTURE+'sheets.mjs',FIXTURE+'make_cases.mjs','pyplot/core/worker-service.mjs','pyplot/core/ml/contracts/config.mjs','pyplot/core/ml/contracts/projection.mjs','pyplot/core/ml/contracts/split-plan.mjs','pyplot/core/ml/contracts/ledger.mjs','pyplot/core/ml/contracts/base.mjs','pyplot/core/ml/contracts/capabilities.mjs','pyplot/core/ml/runtime/asset-list.mjs'].map(load));
 return {...Object.assign({},...parts),given:await json(FIXTURE+'evaluation.json'),reference:await json(FIXTURE+'evaluation-reference.json')};
}
/** A finished result for one case, with the predictions of the reference or others. `change` may edit the case and the worksheet before. */
async function finished(lib,name,{change=()=>{},predict=null,reuse='unused'}={}){
 const item=structuredClone(lib.given.cases.find(value=>value.name===name)),sheet=structuredClone(lib.given.sheet);change({item,sheet});
 const service=lib.createWorkerService(),ask=async(...args)=>service(...args),input=await lib.prepare(ask,item,await lib.enter(ask,sheet)),{config,projection,split}=input,target=projection.columns.find(column=>column.columnId===config.roles.target).values,rows=[...split.holdout.test],actual=rows.map(row=>target[row]);
 const predicted=predict?actual.map(predict):lib.reference.answers[name].finalTest.predicted,error=actual.map((value,index)=>value-predicted[index]),total=values=>values.reduce((sum,value)=>sum+value,0),middle=total(actual)/actual.length,far=total(actual.map(value=>(value-middle)**2));
 const scores=[['rmse',Math.sqrt(total(error.map(value=>value**2))/rows.length)],['mae',total(error.map(Math.abs))/rows.length],['r2',far?1-total(error.map(value=>value**2))/far:null]].map(([measure,value])=>({measure,score:{value,reason:value===null?'All actual values are the same':null}})),one={value:1,reason:null};
 const made={config,projection,split,result:{kind:'ml-result',schemaVersion:1,resultId:'run-1',revision:2,runId:'run-1',state:'evaluated',finishedAt:'2027-01-02T00:00:00.000Z',source:config.source,task:'regression',config:lib.configHash(config),projection:lib.projectionFingerprint(projection),split:lib.splitFingerprint(split),runtime:lib.RUNTIME,
  rows:{train:split.holdout.train.length,test:rows.length,leftOut:projection.rowCount-split.holdout.train.length-rows.length},measure:{id:'rmse',better:'lower'},trials:[{id:'trial-1',settings:{},folds:split.folds.map(()=>one),mean:one,seconds:1}],trialsPlanned:1,selected:'trial-1',features:[],featuresTotal:0,predictions:[{from:'final-test',total:rows.length,rows,actual,predicted}],
  finalTest:{modelId:'model-1',ledgerEntry:'4'.repeat(64),reuse,scores},modelId:'model-1',warnings:[]}};
 return {...made,ledger:recorded(lib,made)};
}
/** The record of final tests that fits this result, as the project writes it. */
function recorded(lib,{config,projection,split,result}){
 const opened=lib.openFinalTest(lib.emptyLedger(),{at:'2027-01-01T00:00:00.000Z',source:config.source,config:result.config,split:result.split,testRows:lib.testRowsHash(projection,split),modelId:'model-1',confirmed:'unused'});
 return lib.closeFinalTest(opened,{at:'2027-01-02T00:00:00.000Z',result:lib.fingerprint(result)});
}
const close=(one,two)=>Math.abs(one-two)<=1e-9*Math.max(1,Math.abs(two));

test('the stored splits are the ones that PyPlot plans, for every way of splitting, and Python proved their rules',async()=>{
 const lib=await all(),{given,reference,SPLITS}=lib;assert.deepEqual(await lib.evaluationPlans(given.sheet),given.plans);assert.deepEqual(JSON.parse(JSON.stringify(lib.EVALUATION)),given.cases);
 assert.deepEqual([...new Set(given.cases.map(item=>item.split.method))].sort(),[...SPLITS].sort());assert.deepEqual(Object.keys(reference.plans),Object.keys(given.plans));assert.deepEqual(Object.keys(reference.answers),given.cases.map(item=>item.name));
 for(const [name,plan] of Object.entries(given.plans)){const {leftOut}=reference.plans[name];assert.equal(plan.train.length+plan.test.length+leftOut,given.sheet.rows.length);}
 // The gap is real, and heats that run across a cut are left out.
 assert.ok(reference.plans.gap.daysBetween>4.5&&reference.plans['grouped-gap'].daysBetween>2&&reference.plans['grouped-ordered'].leftOut>0&&reference.plans.gap.leftOut>0);
 const maker=await readFile(join(ROOT,FIXTURE+'make_evaluation.py'),'utf8');assert.doesNotMatch(maker,/import (?:sklearn|scipy|regression_base)|from (?:sklearn|scipy|regression_base)/);
});
test('Python is told which transform to use, and only that; the result says what its predictions are',async()=>{
 const lib=await all();
 for(const [name,target] of [['ridge-target-log','target-log'],['ridge-target-log1p','target-log1p'],['ridge-grouped',null]]){
  const {config,projection,split}=await finished(lib,name),seen=[],quiet={same:0,wide:false,unseen:0},run={check(){},fold:(train,check)=>({score:[1,null],predicted:Array(check.length/4).fill(2),notes:quiet}),finish:()=>({names:[[0,null]],notes:quiet})};
  const job=lib.regressionEngine.openRun({request:{config,projection,split,runId:'run-1',hashes:{config:'1'.repeat(64),projection:'2'.repeat(64),split:'3'.repeat(64)}},runtime:{python:{toPy:value=>{seen.push(value);return value;},pyimport:()=>({Run:()=>run})}},modelId:'model-1'});
  for(const _ of job.steps());assert.equal(seen[0].target,target);assert.deepEqual(job.finish().warnings.map(item=>item.code),target?['target-transform']:[]);
 }
});
test('the intervals agree with plain numpy for rows, groups and repeats, and are the same every time',async()=>{
 const lib=await all();
 for(const [name,unit] of [['ridge-random','row'],['baseline-random','row'],['ridge-grouped','group'],['baseline-target-log','row'],['ridge-repeats','set of repeated rows']]){
  const made=await finished(lib,name),sure=lib.finalTestUncertainty(made),known=lib.reference.answers[name].intervals;assert.equal(sure.unit,unit);assert.deepEqual(lib.finalTestUncertainty(structuredClone(made)),sure);assert.ok(Object.isFrozen(sure.intervals[0]));
  for(const {measure,low,high,reason} of sure.intervals){const {value}=made.result.finalTest.scores.find(item=>item.measure===measure).score;assert.equal(reason,null);assert.ok(close(low,known[measure][0])&&close(high,known[measure][1]),`${name} ${measure} ${low} ${high} ${known[measure]}`);assert.ok(low<value&&value<high,name);}
 }
});
test('the size of the numbers does not matter to an interval',async()=>{
 const lib=await all(),usual=lib.finalTestUncertainty(await finished(lib,'ridge-random',{predict:(value,index)=>value+(index%7-3)*2}));
 for(const scale of [1e-200,1e-160,1e150]){
  const made=await finished(lib,'ridge-random',{change:({sheet})=>sheet.rows.forEach(row=>{row[5]*=scale;}),predict:(value,index)=>value+(index%7-3)*2*scale});made.result.finalTest.scores=made.result.finalTest.scores.map(({measure},index)=>{const score=[Math.sqrt(made.result.predictions[0].actual.reduce((sum,_,place)=>sum+((place%7-3)*2)**2,0)/57)*scale,made.result.predictions[0].actual.reduce((sum,_,place)=>sum+Math.abs((place%7-3)*2),0)/57*scale,null][index];return {measure,score:{value:score,reason:score===null?'left out here':null}};});made.ledger=recorded(lib,made);
  const sure=lib.finalTestUncertainty(made);for(const index of [0,1])for(const end of ['low','high'])assert.ok(close(sure.intervals[index][end]/scale,usual.intervals[index][end]),`${scale} ${end}`);assert.equal(sure.intervals[2].reason,'left out here');
 }
});
test('no interval is given where none would be honest, and the reason is',async()=>{
 const lib=await all(),reasons=async(name,more)=>{const sure=lib.finalTestUncertainty(await finished(lib,name,more));return sure.intervals.map(({low,high,reason})=>{assert.ok((low===null)===(high===null)&&(low===null)===(reason!==null));return reason;});};
 for(const name of ['ridge-ordered','ridge-gap','ridge-grouped-ordered','ridge-grouped-gap'])for(const reason of await reasons(name))assert.match(reason,/one later period.*would look too sure/,name);
 for(const reason of await reasons('ridge-few'))assert.match(reason,/^The held-back rows come from \d+ groups.* An interval needs at least 20$/);
 // 90 groups of one size would be enough, but here three heats hold most of the rows.
 const uneven=await reasons('ridge-random',{change:({item,sheet})=>{item.split={method:'grouped',seed:3,testPercent:30};sheet.rows.forEach((row,index)=>{row[0]=index%2?'Big '+index%12:'D'+index;});},predict:(value,index)=>value+index%5-2});assert.match(uneven[0],/because of their sizes they count as about \d+\. An interval needs at least 20$/);
 for(const reason of await reasons('ridge-random',{predict:value=>value}))assert.match(reason,/no error at all/);
 const same=await reasons('ridge-random',{predict:value=>value+1});assert.match(same[0],/too much alike/);assert.match(same[1],/too much alike/);assert.equal(same[2],null);
 // Errors that differ only by rounding are alike too.
 const rounded=await reasons('ridge-random',{predict:(value,index)=>value+1+index%3*1e-13});assert.match(rounded[0],/too much alike/);assert.match(rounded[1],/too much alike/);
 const flat=await reasons('ridge-random',{change:({sheet})=>sheet.rows.forEach(row=>{row[5]=5;}),predict:(value,index)=>value+index%3});assert.deepEqual([flat[0],flat[1],flat[2]],[null,null,'All actual values are the same']);
});
test('an interval belongs to one finished result: other data, another recipe, changed scores or an unfinished test are refused',async()=>{
 const lib=await all(),made=await finished(lib,'ridge-random'),refused=(change,message)=>{const other={...made,result:structuredClone(made.result)};change(other);if(other.result.finalTest)other.ledger=recorded(lib,other);assert.throws(()=>lib.finalTestUncertainty(other),message);};
 refused(other=>Object.assign(other.result,{state:'selected',finalTest:null,predictions:[]}),/no finished final test/);refused(other=>{other.config={...made.config,policies:{...made.config.policies,censored:'reject'}};},/other data or another configuration/);refused(other=>{other.projection=structuredClone(made.projection);other.projection.columns[0].values[0]+=1;},/other data/);
 refused(other=>{other.result.finalTest.scores[0].score.value*=1.001;},/does not follow from the saved predictions/);refused(other=>{const [item]=other.result.predictions;for(const key of ['rows','actual','predicted'])item[key].pop();},/no prediction/);
 assert.equal(lib.finalTestUncertainty(made).notes.length,3);const reused=lib.finalTestUncertainty(await finished(lib,'ridge-grouped',{reuse:'same-rows'}));assert.match(reused.notes.at(-1),/used before.*look better than they are/);assert.ok(lib.finalTestUncertainty(made).notes.some(note=>/only if the rows are independent/.test(note)));
 for(const sure of [lib.finalTestUncertainty(made),reused])assert.ok(sure.notes.some(note=>/nominal level, not a promise.*substantially lower/.test(note)));assert.ok(reused.notes.some(note=>/assumes that the groups are independent of each other/.test(note)));assert.ok(lib.finalTestUncertainty(await finished(lib,'ridge-repeats')).notes.some(note=>/sets of repeated rows are independent of each other/.test(note)));
});
test('654-02: nothing is said about a result whose rows, targets, predictions or split are not the original ones, with or without an interval',async()=>{
 const lib=await all();
 // One with intervals, one in time order and one with too few groups: the last two only give reasons, and have to refuse just the same.
 for(const name of ['ridge-random','ridge-grouped','ridge-grouped-gap','ridge-few']){
  const made=await finished(lib,name),[usual]=made.result.predictions,train=made.split.holdout.train,other=await finished(lib,name==='ridge-random'?'ridge-repeats':'ridge-random');assert.ok(lib.finalTestUncertainty(made).intervals.length===3);
  // Even if somebody wrote a new record for the changed result, so that its hash fits.
  const refused=(change,message,record=true)=>{const changed={...made,result:structuredClone(made.result)};change(changed,changed.result.predictions[0]);if(record)changed.ledger=recorded(lib,changed);assert.throws(()=>lib.finalTestUncertainty(changed),error=>{assert.match(error.message,message,name);assert.match(error.code,/^ML_/);return true;});};
  const rescored=(changed,item)=>{const error=item.actual.map((value,index)=>value-item.predicted[index]),sum=values=>values.reduce((total,value)=>total+value,0),middle=sum(item.actual)/error.length;changed.result.finalTest.scores=[['rmse',Math.sqrt(sum(error.map(value=>value**2))/error.length)],['mae',sum(error.map(Math.abs))/error.length],['r2',1-sum(error.map(value=>value**2))/sum(item.actual.map(value=>(value-middle)**2))]].map(([measure,value])=>({measure,score:{value,reason:null}}));};
  refused((_,item)=>{item.rows[0]=made.projection.rowCount+5;},/not held back/);refused((_,item)=>{item.rows[0]=9999;},/not held back/);refused((_,item)=>{item.rows[0]=train[0];},/not held back/);refused((_,item)=>{[item.rows[0],item.rows[1]]=[item.rows[1],item.rows[0]];},/the actual values/);
  refused((changed,item)=>{item.actual[0]+=1;rescored(changed,item);},/the actual values/);refused((changed,item)=>{item.actual[0]+=1;item.predicted[0]+=1;},/the actual values/);
  refused((_,item)=>{item.predicted[0]+=1;},/does not follow from the saved predictions/);
  // Predictions that were changed together with their scores fit each other. The record of the project still knows the real ones.
  refused((changed,item)=>{item.predicted=item.actual.map((value,index)=>value+(item.predicted[index]-value)/2);rescored(changed,item);},/not the result that the project recorded/,false);
  refused(changed=>{changed.ledger=lib.emptyLedger();},/not the result that the project recorded/,false);refused(changed=>{changed.ledger=other.ledger;},/not the result that the project recorded/,false);
  // Another split, a split that was changed, and a result that claims another one.
  const moved=structuredClone(made.split);moved.holdout={train:Uint32Array.from([...train.slice(1)]),test:Uint32Array.from([...made.split.holdout.test,train[0]]).sort()};
  refused(changed=>{changed.split=moved;},/same group|uses only part of a group|held-back row|leaves|earlier|requested|another split|outside its own period/);refused(changed=>{changed.split={...made.split,folds:made.split.folds.toReversed()};},/another split|time order|earlier/);refused(changed=>{changed.split=other.split;},/other data|does not follow/);refused(changed=>{changed.result.split='5'.repeat(64);},/another split/);refused(changed=>{changed.split=undefined;},/split/i,false);
  refused(changed=>{changed.result.rows={...changed.result.rows,train:changed.result.rows.train-1,leftOut:changed.result.rows.leftOut+1};},/row counts/);
  assert.deepEqual(made.result.predictions[0],usual);
 }
});
test('the measured shares behind the 95% are on file, and the limit of 20 groups follows from them',async()=>{
 const {LEAST,LEVEL,given}=await all(),{results,tests}=await json(FIXTURE+'coverage.json');assert.ok(given&&tests>=2000);assert.deepEqual([LEAST,LEVEL],[20,.95]);assert.equal(results.length,30);
 const enough=results.filter(item=>item.units>=LEAST);for(const {errors,units,used,percentile} of enough){for(const key of ['rmse','mae','r2'])assert.ok(used[key]>=(errors==='lopsided'?.78:.87),`${errors} ${units} ${key} ${used[key]}`);assert.ok(used.rmse>percentile.rmse,`${errors} ${units}`);}
 for(const {errors,used} of enough.filter(item=>item.units===100))assert.ok(used.rmse>=.9&&used.rmse<=.97,errors);
});
