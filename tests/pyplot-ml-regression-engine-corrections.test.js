// Four corrections from the independent audit of the base regression engine (ML08-P1-01 to 04), without a browser. The same four are checked with the
// real Python in Chromium and WebKit by scripts/pyplot-ml-regression-engine-browser.mjs: scales, transfers, stepNames and names.
const assert=require('node:assert/strict'),{readFile}=require('node:fs/promises'),{test}=require('node:test'),{join}=require('node:path');
const ROOT=join(__dirname,'..'),ENGINE='pyplot/core/ml/slices/regression-base/engine/',FIXTURE='tests/fixtures/pyplot-reference/ml/regression-base/',load=path=>import('../'+path),json=async path=>JSON.parse(await readFile(join(ROOT,path),'utf8'));
async function all(){
 const [engine,sheets,{createWorkerService},{createMLDataService},{addWorkerOperation},watch,{readMLResult},{LIMITS}]=await Promise.all([load(ENGINE+'engine.mjs'),load(FIXTURE+'sheets.mjs'),load('pyplot/core/worker-service.mjs'),load('pyplot/core/ml/integration/data-service.mjs'),load('pyplot/core/worker-service.mjs'),load(FIXTURE+'watch.mjs'),load('pyplot/core/ml/contracts/result.mjs'),load('pyplot/core/ml/contracts/limits.mjs')]);
 try{addWorkerOperation('mlData',createMLDataService);}catch{}
 return {...engine,...sheets,createWorkerService,...watch,readMLResult,LIMITS,given:await json(FIXTURE+'cases.json'),reference:await json(FIXTURE+'reference.json')};
}
async function request(lib,name,change=()=>{}){
 const item=structuredClone(lib.given.cases.find(value=>value.name===name)),sheet=structuredClone(lib.given.sheets[item.sheet]);change({item,sheet});const service=lib.createWorkerService(),ask=async(...args)=>service(...args);
 return {...await lib.prepare(ask,item,await lib.enter(ask,sheet)),sheet,runId:'run-1',hashes:{config:'1'.repeat(64),projection:'2'.repeat(64),split:'3'.repeat(64)}};
}
/** Python that only answers. Everything it is handed goes through the same spy as in the browsers. */
function spied(lib,names=[[0,null]]){
 const notes=[],quiet={same:0,wide:false,unseen:0},method=call=>Object.assign(call,{destroy(){}}),Run=method(()=>({check:method(()=>undefined),fold:method((train,check)=>({score:[1,null],predicted:Array(check.length/4).fill(2),notes:quiet})),finish:method(()=>({names,notes:quiet})),test:method(rows=>({scores:{rmse:[1,null],mae:[1,null],r2:[0,null]},predicted:Array(rows.length/4).fill(2)})),destroy(){}}));
 return {notes,runtime:{python:lib.watched({toPy:value=>({...value,toJs(){},destroy(){}}),pyimport:()=>({Run,destroy(){}})},(name,args)=>notes.push([name,args]))}};
}
const runAll=job=>{for(const _ of job.steps());return job;},floats=bytes=>[...new Float64Array(bytes.slice().buffer)],ids=bytes=>[...new Uint32Array(bytes.slice().buffer)];

test('P1-01: the references for very small and very large targets are not zeros, and follow the same questions at normal size',async()=>{
 const {given,reference}=await all();assert.deepEqual(Object.keys(reference.scaled),given.scaled.map(item=>item.name));assert.deepEqual([...new Set(given.scaled.map(item=>item.scale))],[1e-200,1e-160,1e97]);
 const same={linear:'linear-all',ridge:'ridge-all',baseline:'baseline-mean'};
 for(const {name,scale} of given.scaled){const one=reference.scaled[name].finalTest,usual=reference.answers[same[name.split('-')[0]]].finalTest;for(const key of ['rmse','mae'])assert.ok(one[key]>0&&Math.abs(one[key]/scale/usual[key]-1)<1e-9,name+key);assert.ok(Math.abs(one.r2-usual.r2)<1e-9,name);}
});
test('P1-02: no held-back number reaches Python before the final test, which gets exactly those rows',async()=>{
 const lib=await all(),held=new Set(lib.given.splits.steel.test),secret=new Set(),input=await request(lib,'linear-all',({sheet})=>sheet.rows.forEach((row,index)=>{if(held.has(index)){for(const column of [1,2,3,4,5,6])secret.add(row[column]=-(column*1e6+index)-.5);row[7]='Held only';secret.add(row[9]=1e7+index+.25);}}));
 assert.deepEqual([...input.split.holdout.test],[...held]);assert.equal(secret.size,held.size*7);
 const {notes,runtime}=spied(lib),job=runAll(lib.regressionEngine.openRun({request:input,runtime,modelId:'model-1'}));job.finish();const {model}=job,train=[...input.split.holdout.train];
 assert.deepEqual(notes.map(([name])=>name),['setup','Run','check','fold','fold','fold','fold','finish']);
 for(const [name,args] of notes)assert.ok(lib.numbersIn(args).every(value=>!secret.has(value)),name);
 // The constructor: the training rows in their order, with their own positions and targets, and nothing else.
 const [table,target,rows]=notes[1][1];assert.deepEqual(ids(rows),train);assert.deepEqual(floats(target),train.map(row=>input.sheet.rows[row][9]));assert.equal(floats(table).length,train.length*8);assert.ok(!JSON.stringify(notes[0]).includes('Held only'));
 input.split.folds.forEach((fold,index)=>assert.deepEqual([ids(notes[3+index][1][0]),ids(notes[3+index][1][1])],[[...fold.train],[...fold.check]]));
 notes.length=0;const final=lib.regressionEngine.openFinalTest({request:{modelId:'model-1',ledgerEntry:'4'.repeat(64)},model});runAll(final);
 assert.deepEqual(notes.map(([name])=>name),['test']);const [testRows,cells,actual]=notes[0][1];assert.deepEqual(ids(testRows),[...held]);assert.deepEqual(floats(actual),[...held].map(row=>input.sheet.rows[row][9]));assert.equal(floats(cells).filter(value=>secret.has(value)).length,held.size*6);assert.deepEqual(final.finish().predictions.actual,floats(actual));
});
test('P1-02: a category that only held-back rows have has no code of its own, and changes no other code',async()=>{
 const lib=await all(),held=new Set(lib.given.splits.steel.test),change=names=>({sheet})=>sheet.rows.forEach((row,index)=>{if(held.has(index))row[8]=names[index%names.length];}),seen=[];
 for(const names of [['X52'],['AAA','Aab','X53','zz',null]]){
  const input=await request(lib,'linear-all',change(names)),{notes,runtime}=spied(lib),job=runAll(lib.regressionEngine.openRun({request:input,runtime,modelId:'model-1'})),grade=input.config.roles.predictors.at(-1).columnId,{levels,codes}=lib.trainingLevels(input).get(grade),all=input.projection.columns.find(item=>item.columnId===grade).levels;
  assert.deepEqual(levels,['X52','X60','X65','X70']);assert.deepEqual(all.map((name,index)=>codes[index+1]),all.map(name=>levels.includes(name)?levels.indexOf(name)+1:5));
  assert.deepEqual(new Set(floats(job.model.table).filter((_,index)=>index%8===7).map(value=>Number.isNaN(value)?null:value)),new Set(names[0]==='X52'?[1]:[5,null]));seen.push(notes.map(([name,args])=>[name,lib.numbersIn(args).map(String)]));
 }
 assert.deepEqual(seen[0],seen[1]);
});
test('P1-03: Python never gets the names of the steps, and the configuration keeps them',async()=>{
 const lib=await all(),sent=[];
 for(const names of [['fill','scale','blank','encode','model'],['steps','memory','f__x','verbose','transformers']]){
  const input=await request(lib,'ridge-all',({item})=>[...item.numeric,...item.category,item.model].forEach((step,index)=>{step.id=names[index];})),{notes,runtime}=spied(lib);runAll(lib.regressionEngine.openRun({request:input,runtime,modelId:'model-1'}));
  const {numeric,category,model}=input.config.pipeline;assert.deepEqual([...numeric,...category,model].map(step=>step.id),names);assert.ok(!/"id"/.test(JSON.stringify(notes[0])));sent.push(JSON.stringify(notes.map(([name,args])=>[name,args.map(value=>value instanceof Uint8Array?[...value]:value)])));
 }
 assert.equal(sent[0],sent[1]);
});
test('P1-04: names are unique for long, imitating and blank values, and for columns that look like a name',async()=>{
 const {featureName,LIMITS}=await all(),long='x'.repeat(LIMITS.levelCharacters-1),levels=[long+'a',long+'b','blank','rare values','','a','"','…','😀'.repeat(250)],columns=['a','a: blank','a: rare values','a = "a"','a = "a','b'.repeat(150),'b'.repeat(151),'b'.repeat(4096),'b'.repeat(4095)+'c'];
 const every=(columns,levels)=>columns.flatMap((_,place)=>[null,0,-1,...levels.map((_,index)=>index+1)].map(code=>featureName([place,code],columns.map(columnId=>({columnId})),new Map(columns.map(id=>[id,levels]))).name));
 const first=every(columns,levels);assert.equal(new Set(first).size,first.length);assert.ok(first.every(name=>name.length<=600&&name.isWellFormed()));
 // Every name so far, and every ending of one, becomes a value and a column.
 const copies=[...new Set(first.filter(name=>/#[0-9a-f]{64}$/.test(name)).flatMap(name=>[name,name.slice(name.indexOf('"')+1),name.slice(name.indexOf('"')+1,-1)]))].filter(text=>text.length<=LIMITS.levelCharacters);assert.ok(copies.length>20);
 const second=every([...columns,...copies.slice(0,40)],[...levels,...copies]);assert.equal(new Set(second).size,second.length);for(const name of first)assert.ok(second.includes(name));
});
test('P1-04: what only the held-back rows hold changes no name, and the result contract takes all of them',async()=>{
 const lib=await all(),held=new Set(lib.given.splits.steel.test),long='L'.repeat(480),names=[[6,0],[6,1],[6,2],[6,3],[6,4],[7,0],[7,-1],[0,null]],out=[];let imitation='zz';
 for(const only of [()=>['Line 1','X52'],index=>[[imitation,'A first value',long+'0',null][index%4],index%2?'AAA':null]]){
  const input=await request(lib,'linear-all',({sheet})=>sheet.rows.forEach((row,index)=>{[row[7],row[8]]=held.has(index)?only(index):[[long+'a',long+'b','blank','rare values',null][index%5],index%40===0?'seldom':'grade '+index%3];}));
  // The projection keeps its own IDs, so a fixed one makes the two runs comparable, hash included.
  const plain=text=>input.config.roles.predictors.reduce((all,item,index)=>all.replaceAll(item.columnId,'column-'+index),text),again=value=>JSON.parse(plain(JSON.stringify(value))),same={...input,config:again(input.config),projection:{...input.projection,columns:input.projection.columns.map(item=>({...item,columnId:plain(item.columnId)}))}};
  const {runtime}=spied(lib,names),result=lib.readMLResult(runAll(lib.regressionEngine.openRun({request:same,runtime,modelId:'model-1'})).finish());assert.equal(new Set(result.features.map(item=>item.name)).size,names.length);out.push(result.features);
  const cut=result.features.find(item=>item.name.includes('…')).name;imitation=cut.slice(cut.indexOf('"')+1);
 }
 assert.deepEqual(out[0],out[1]);assert.equal(out[0].filter(item=>/…" #[0-9a-f]{64}$/.test(item.name)).length,2);
});
